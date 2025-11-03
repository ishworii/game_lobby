import asyncio
import time
from typing import Dict, Set, Tuple

import grpc

import lobby_pb2 as pb
import lobby_pb2_grpc as rpc

# in memory room for now
Rooms = Dict[str, Dict[str, asyncio.Queue]]


class LobbyServicer(rpc.LobbyServicer):
    def __init__(self):
        self.rooms: Rooms = {}
        self.lock: asyncio.Lock = asyncio.Lock()

    async def _broadcast(
        self, room_id: str, event: pb.ServerEvent
    ):
        async with self.lock:
            users = self.rooms.get(room_id, {})
            print(
                f"[BROADCAST] room={room_id}, event={pb.ServerEventType.Name(event.type)}, text={event.text}"
            )

            for q in users.values():
                if q.qsize() < 1000:
                    q.put_nowait(event)

    async def _presence_snapshot(
        self, room_id: str
    ) -> pb.ServerEvent:
        async with self.lock:
            users = self.rooms.get(room_id, {})
            ids = list(users.keys())
            return pb.ServerEvent(
                type=pb.PRESENCE_SNAPSHOT,
                room_id=room_id,
                server_ts=int(time.time() * 1000),
                presence=pb.Presence(user_id=ids),
            )

    async def _register(self, room_id: str, user_id: str, out_queue: asyncio.Queue):
        async with self.lock:
            room = self.rooms.setdefault(room_id, {})
            room[user_id] = out_queue

    async def _unregister(self, room_id: str, user_id: str, display: str):
        async with self.lock:
            room = self.rooms.get(room_id, {})
            room.pop(user_id, None)
            if not room:
                self.rooms.pop(room_id, None)

        # announce leave
        await self._broadcast(
            room_id,
            pb.ServerEvent(
                type=pb.USER_LEFT,
                room_id=room_id,
                user_id=user_id,
                text=f"{display or user_id} left",
                server_ts=int(time.time() * 1000),
            ),
        )

    async def Join(self, request: pb.JoinRequest, context):
        """
        Server-side streaming RPC for joining a room and receiving events.
        The client sends a JoinRequest and receives a stream of ServerEvents.
        """
        room_id = request.room_id.strip()
        user_id = request.user_id.strip()
        display = request.display.strip() or user_id
        out_queue: asyncio.Queue = asyncio.Queue(maxsize=1000)

        print(f"[JOIN] {user_id} joined room {room_id}")

        try:
            # Register user in room
            await self._register(room_id, user_id, out_queue)

            # Send presence snapshot first
            presence_event = await self._presence_snapshot(room_id)
            yield presence_event

            # Announce join to room
            await self._broadcast(
                room_id,
                pb.ServerEvent(
                    type=pb.USER_JOINED,
                    room_id=room_id,
                    user_id=user_id,
                    text=f"{display} joined",
                    server_ts=int(time.time() * 1000),
                ),
            )

            # Stream events from queue to client
            while True:
                event = await out_queue.get()
                yield event

        except asyncio.CancelledError:
            print(f"[DISCONNECT] {user_id} from room {room_id}")
            await self._unregister(room_id, user_id, display)
            raise
        except Exception as e:
            print(f"[ERROR] {user_id}: {e}")
            await self._unregister(room_id, user_id, display)
            raise

    async def SendMessage(self, request: pb.ChatMessage, context):
        """
        Unary RPC for sending a chat message.
        Returns an ACK ServerEvent.
        """
        room_id = request.room_id.strip()
        user_id = request.user_id.strip()
        text = request.text.strip()

        print(f"[CHAT] {user_id}: {text}")

        # Broadcast the chat message to all users in the room
        await self._broadcast(
            room_id,
            pb.ServerEvent(
                type=pb.CHAT_BROADCAST,
                room_id=room_id,
                user_id=user_id,
                text=text,
                server_ts=int(time.time() * 1000),
            ),
        )

        # Return ACK
        return pb.ServerEvent(
            type=pb.ACK,
            room_id=room_id,
            user_id=user_id,
            text="message sent",
            server_ts=int(time.time() * 1000),
        )

    async def SendHeartbeat(self, request: pb.HeartBeat, context):
        """
        Unary RPC for sending a heartbeat.
        Returns an ACK ServerEvent.
        """
        user_id = request.user_id.strip()
        print(f"[HEARTBEAT] {user_id}")

        # Return ACK
        return pb.ServerEvent(
            type=pb.ACK,
            user_id=user_id,
            text="pong",
            server_ts=int(time.time() * 1000),
        )


async def serve():
    server = grpc.aio.server(
        options=[
            ("grpc.max_send_message_length", 10 * 1024 * 1024),
            ("grpc.max_receive_message_length", 10 * 1024 * 1024),
        ]
    )
    rpc.add_LobbyServicer_to_server(LobbyServicer(), server)
    server.add_insecure_port("[::]:50051")
    print("Lobby server on :50051")
    await server.start()
    await server.wait_for_termination()


if __name__ == "__main__":
    asyncio.run(serve())
