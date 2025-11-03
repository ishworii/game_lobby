import { LobbyClient } from "./proto/lobby_grpc_web_pb.js";

const client = new LobbyClient("http://localhost:8080", null, null);

export default client;
