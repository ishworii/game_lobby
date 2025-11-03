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
        self, room_id: str, event: pb.ServerEventType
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
    ) -> pb.ServerEventType:
        async with self.lock:
            users = self.rooms.get(room_id, {})
            ids = list(users.keys())
            return pb.ServerEvent(
                type=pb.PRESENCE_SNAPSHOT,
                room_id=room_id,
                server_ts=int(time.time() * 1000),
                presence=pb.Presence(user_id=ids),
            )

    async def Join(self, request_iterator, context):
        # per connection state
        room_id = None
        user_id = None
        display = None
        out_queue: asyncio.Queue = asyncio.Queue(maxsize=1000)

        async def sender():
            try:
                while True:
                    event = await out_queue.get()
                    yield event
            except asyncio.CancelledError:
                return

        async def register(_room_id: str, _user_id: str):
            async with self.lock:
                room = self.rooms.setdefault(_room_id, {})
                room[_user_id] = out_queue

        async def unregister():
            nonlocal room_id, user_id
            if room_id and user_id:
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

        send_task = None
        print("[JOIN START] new connection")
        try:
            # first, expect a join request inside ClientEvent
            async for msg in request_iterator:
                # if its first msg, must be join
                if room_id is None:
                    if not msg.HasField("join"):
                        await context.abort(
                            grpc.StatusCode.INVALID_ARGUMENT,
                            "First msg must be join",
                        )
                    room_id = msg.join.room_id.strip()
                    user_id = msg.join.user_id.strip()
                    display = msg.join.display.strip() or user_id
                    print(f"[JOIN] {user_id} joined room {room_id}")

                    await register(room_id, user_id)

                    # start sender generation after register
                    await out_queue.put(
                        await self._presence_snapshot(room_id)
                    )

                    # announce join to room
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
                    # after join,process further messages
                    continue
                # after joined
                if msg.HasField("chat"):
                    chat = msg.chat
                    print(
                        f"[CHAT] {msg.chat.user_id}: {msg.chat.text}"
                    )
                    await self._broadcast(
                        chat.room_id,
                        pb.ServerEvent(
                            type=pb.CHAT_BROADCAST,
                            room_id=chat.room_id,
                            user_id=chat.user_id,
                            text=chat.text,
                            server_ts=int(time.time() * 1000),
                        ),
                    )
                elif msg.HasField("heartbeat"):
                    # ack to keep connection healthy
                    await out_queue.put(
                        pb.ServerEvent(
                            type=pb.ACK,
                            room_id=room_id,
                            user_id=user_id,
                            text="pong",
                            server_ts=int(time.time() * 1000),
                        )
                    )
                else:
                    # unknown,ignore
                    pass
            await unregister()
        except asyncio.CancelledError:
            await unregister()
            raise
        except grpc.RpcError:
            await unregister()
            raise
        finally:
            print("[DISCONNECT]", user_id)
            pass
        if send_task is not None:
            async for ev in send_task:
                yield ev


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
