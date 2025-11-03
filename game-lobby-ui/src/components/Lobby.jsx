import { useRef, useState } from "react";
import client from "../grpcClient";
import {
    ChatMessage,
    JoinRequest,
    ServerEventType,
} from "../proto/lobby_pb";

export default function Lobby() {
  const [joined, setJoined] = useState(false);
  const [roomId, setRoomId] = useState("room_1");
  const [userId, setUserId] = useState("");
  const [messages, setMessages] = useState([]);
  const streamRef = useRef(null);

  // join handler
  const handleJoin = () => {
  if (!userId) return alert("Please enter your name");

  const joinReq = new JoinRequest();
  joinReq.setRoomId(roomId);
  joinReq.setUserId(userId);
  joinReq.setDisplay(userId);

  const stream = client.join(joinReq, {});
  streamRef.current = stream;

  stream.on("data", (response) => {
    const type = response.getType();
    const text = response.getText();
    const sender = response.getUserId();

    const typeName = Object.keys(ServerEventType).find(
      (key) => ServerEventType[key] === type
    );

    setMessages((prev) => [
      ...prev,
      { sender, text, type: typeName || "UNKNOWN" },
    ]);
  });

  stream.on("end", () => {
    console.log("Stream ended");
  });

  stream.on("error", (err) => {
    console.error("Stream error:", err);
  });

  setJoined(true);
};


  const handleSend = (text) => {
    const chat = new ChatMessage();
    chat.setRoomId(roomId);
    chat.setUserId(userId);
    chat.setText(text);
    chat.setClientTs(Date.now());

    // Use the new sendMessage unary call instead of streaming
    client.sendMessage(chat, {}, (err, response) => {
      if (err) {
        console.error("Error sending message:", err);
      }
    });
  };

  return (
    <div className="h-screen flex flex-col items-center justify-center bg-slate-900 text-white">
      {!joined ? (
        <div className="p-8 bg-slate-800 rounded-xl shadow-lg w-80">
          <h1 className="text-xl font-bold mb-4 text-center">
            Join Game Lobby
          </h1>
          <input
            className="w-full mb-2 p-2 rounded bg-slate-700"
            placeholder="Your name"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          />
          <input
            className="w-full mb-4 p-2 rounded bg-slate-700"
            placeholder="Room ID"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
          />
          <button
            className="w-full py-2 bg-indigo-600 rounded hover:bg-indigo-700"
            onClick={handleJoin}
          >
            Join
          </button>
        </div>
      ) : (
        <div className="flex flex-col w-full max-w-md h-[80vh] bg-slate-800 rounded-xl overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`p-2 rounded ${
                  m.type === "CHAT_BROADCAST"
                    ? "bg-indigo-700"
                    : "bg-slate-700 text-sm opacity-80"
                }`}
              >
                <b>{m.sender}:</b> {m.text}
              </div>
            ))}
          </div>
          <MessageInput onSend={handleSend} />
        </div>
      )}
    </div>
  );
}

function MessageInput({ onSend }) {
  const [text, setText] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (text.trim()) {
      onSend(text);
      setText("");
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex border-t border-slate-700 bg-slate-900"
    >
      <input
        className="flex-1 p-3 bg-slate-900 text-white outline-none"
        placeholder="Type a message..."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button
        type="submit"
        className="px-4 bg-indigo-600 hover:bg-indigo-700 font-bold"
      >
        Send
      </button>
    </form>
  );
}
