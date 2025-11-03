import asyncio
import time

import grpc

import lobby_pb2 as pb
import lobby_pb2_grpc as rpc

ROOM = "room_1"
USER = "alice"


async def main():
    async with grpc.aio.insecure_channel(
        "localhost:50051"
    ) as channel:
        stub = rpc.LobbyStub(channel)

        async def gen():
            # first msg join
            yield pb.ClientEvent(
                join=pb.JoinRequest(
                    room_id=ROOM, user_id=USER, display="Alice"
                )
            )
            # send a chat
            yield pb.ClientEvent(
                chat=pb.ChatMessage(
                    room_id=ROOM,
                    user_id=USER,
                    text="hello world",
                    client_ts=int(time.time() * 1000),
                )
            )

            # heartbeats
            for _ in range(3):
                await asyncio.sleep(2)
                yield pb.ClientEvent(
                    heartbeat=pb.HeartBeat(
                        user_id=USER,
                        client_ts=int(time.time() * 1000),
                    )
                )

        # receive + print events
        async for event in stub.Join(gen()):
            print(
                f"<-[{pb.ServerEventType.Name(event.type)}] {event.text or event.user_id} @{event.server_ts}"
            )
            if event.type == pb.PRESENCE_SNAPSHOT:
                print("Presence : ", list(event.presence.user_ids))


if __name__ == "__main__":
    asyncio.run(main())
