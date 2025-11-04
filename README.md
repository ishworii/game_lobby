# Game Lobby - Real-time Chat Application

A real-time multiplayer lobby system built with gRPC, Python, React, and Envoy proxy. This application demonstrates bidirectional communication between a web client and gRPC backend using gRPC-Web.

## Architecture

```
Browser (React:3000)
    ↓ HTTP/1.1 + gRPC-Web
Envoy Proxy (:8080) [CORS enabled]
    ↓ HTTP/2 + gRPC
Python Backend (:50051)
```

## Tech Stack

### Backend
- Python 3.x
- gRPC (asyncio)
- Protocol Buffers

### Frontend
- React 19
- gRPC-Web
- TailwindCSS

### Infrastructure
- Envoy Proxy (v1.28)
- Docker

## Features

- Real-time messaging with server-side streaming
- Multiple chat rooms
- User presence tracking
- Join/leave notifications
- Connection status indicators
- Modern, responsive UI

## Project Structure

```
game_lobby/
├── backend/
│   ├── server.py              # Python gRPC server
│   ├── lobby_pb2.py           # Generated protobuf code
│   └── lobby_pb2_grpc.py      # Generated gRPC code
├── proto/
│   └── lobby.proto            # Protocol buffer definitions
├── game-lobby-ui/
│   ├── src/
│   │   ├── components/
│   │   │   └── Lobby.jsx      # Main chat component
│   │   ├── proto/
│   │   │   ├── lobby_pb.js    # Generated JS protobuf
│   │   │   └── lobby_grpc_web_pb.js  # Generated gRPC-Web client
│   │   ├── grpcClient.js      # gRPC client setup
│   │   └── App.js
│   └── package.json
└── envoy.yaml                 # Envoy proxy configuration
```

## Prerequisites

- Python 3.8+
- Node.js 16+
- Docker
- grpc-tools for Python
- protoc compiler
- protoc-gen-grpc-web

## Installation

### 1. Install Python dependencies

```bash
cd backend
pip install grpcio grpcio-tools
```

### 2. Install Node dependencies

```bash
cd game-lobby-ui
npm install
```

### 3. Generate Protocol Buffer code

For Python (from game_lobby directory):
```bash
python -m grpc_tools.protoc -I./proto --python_out=./backend --grpc_python_out=./backend ./proto/lobby.proto
```

For JavaScript (from game_lobby directory):
```bash
protoc -I=./proto lobby.proto \
  --js_out=import_style=commonjs:./game-lobby-ui/src/proto \
  --grpc-web_out=import_style=commonjs,mode=grpcwebtext:./game-lobby-ui/src/proto
```

## Configuration

### Update Envoy Configuration

Before starting Envoy, update the backend address in `envoy.yaml`:

1. Get your local network IP:
   ```bash
   ipconfig getifaddr en0  # macOS
   # or
   hostname -I | awk '{print $1}'  # Linux
   ```

2. Update line 56 in `envoy.yaml` with your IP:
   ```yaml
   address: YOUR_LOCAL_IP  # e.g., 10.0.0.69
   port_value: 50051
   ```

## Running the Application

### 1. Start the Backend Server

```bash
cd backend
python server.py
```

The server will start on port 50051.

### 2. Start Envoy Proxy

From the game_lobby directory:

```bash
docker run -d --rm --name game-lobby-envoy \
  -p 8080:8080 -p 9901:9901 \
  -v $(pwd)/envoy.yaml:/etc/envoy/envoy.yaml \
  envoyproxy/envoy:v1.28-latest
```

Envoy will be available on:
- Port 8080: gRPC-Web proxy
- Port 9901: Admin interface

### 3. Start the React Application

```bash
cd game-lobby-ui
npm start
```

The app will open at http://localhost:3000

## Usage

1. Open http://localhost:3000 in your browser
2. Enter your name
3. Enter a room ID (e.g., "room_1")
4. Click "Join Room"
5. Start sending messages

### Testing with Multiple Users

1. Open multiple browser tabs or windows
2. Join the same room with different names
3. Messages will appear in real-time across all connected clients

## API Reference

### gRPC Service Definition

```protobuf
service Lobby {
  // Join a room and receive a stream of events
  rpc Join(JoinRequest) returns (stream ServerEvent);

  // Send a chat message
  rpc SendMessage(ChatMessage) returns (ServerEvent);

  // Send heartbeat
  rpc SendHeartbeat(HeartBeat) returns (ServerEvent);
}
```

### Message Types

**JoinRequest**
- room_id: string
- user_id: string
- display: string

**ChatMessage**
- room_id: string
- user_id: string
- text: string
- client_ts: int64

**ServerEvent**
- type: ServerEventType (USER_JOINED, USER_LEFT, CHAT_BROADCAST, etc.)
- room_id: string
- user_id: string
- text: string
- server_ts: int64
- presence: Presence (list of active users)

## Development

### Regenerating Protocol Buffers

After modifying `proto/lobby.proto`, regenerate the code:

```bash
# Python
python -m grpc_tools.protoc -I./proto --python_out=./backend --grpc_python_out=./backend ./proto/lobby.proto

# JavaScript
protoc -I=./proto lobby.proto \
  --js_out=import_style=commonjs:./game-lobby-ui/src/proto \
  --grpc-web_out=import_style=commonjs,mode=grpcwebtext:./game-lobby-ui/src/proto
```

### Viewing Envoy Logs

```bash
docker logs game-lobby-envoy
```

### Stopping Services

```bash
# Stop Envoy
docker stop game-lobby-envoy

# Stop backend (Ctrl+C in the terminal)

# Stop React app (Ctrl+C in the terminal)
```

## Troubleshooting

### CORS Errors

Ensure Envoy is running with the updated configuration that includes CORS settings. The envoy.yaml file includes:
- CORS filter in http_filters
- CORS policy in virtual_hosts with allow_origin_string_match

### 503 Service Unavailable

This means Envoy cannot reach the backend:
1. Verify the backend is running on port 50051
2. Check that the IP address in envoy.yaml matches your local IP
3. Restart the Envoy container after configuration changes

### Messages Not Appearing

1. Open browser console (F12) to check for errors
2. Verify connection status indicator shows "connected"
3. Check backend logs for incoming requests
4. Verify Envoy logs show successful proxying

### Connection Refused

If you see "connection refused" errors:
1. Ensure all services are running
2. Check that ports are not being used by other applications
3. On macOS, ensure your firewall allows the connections

## Notes

- gRPC-Web does not support bidirectional streaming, so the implementation uses server-side streaming for receiving events and unary calls for sending messages
- The backend stores room state in memory, so restarting the server will clear all rooms
- Envoy requires the host machine's local network IP (not localhost or 127.0.0.1) when running in Docker on macOS
- If your IP address changes (e.g., switching networks), update envoy.yaml and restart the Envoy container

## License

This is a demonstration project for educational purposes.
