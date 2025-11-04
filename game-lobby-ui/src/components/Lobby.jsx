import { useRef, useState, useEffect } from "react";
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
  const [error, setError] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const streamRef = useRef(null);
  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // join handler
  const handleJoin = () => {
    if (!userId) return alert("Please enter your name");

    setConnectionStatus("connecting");
    setError(null);

    const joinReq = new JoinRequest();
    joinReq.setRoomId(roomId);
    joinReq.setUserId(userId);
    joinReq.setDisplay(userId);

    console.log("Attempting to join room:", roomId, "as user:", userId);

    try {
      const stream = client.join(joinReq, {});
      streamRef.current = stream;

      stream.on("data", (response) => {
        console.log("Received event from server:", response.toObject());
        const type = response.getType();
        const text = response.getText();
        const sender = response.getUserId();

        const typeName = Object.keys(ServerEventType).find(
          (key) => ServerEventType[key] === type
        );

        setMessages((prev) => [
          ...prev,
          {
            sender: sender || "System",
            text: text || "",
            type: typeName || "UNKNOWN",
            timestamp: Date.now()
          },
        ]);

        if (connectionStatus !== "connected") {
          setConnectionStatus("connected");
        }
      });

      stream.on("status", (status) => {
        console.log("Stream status:", status);
      });

      stream.on("end", () => {
        console.log("Stream ended");
        setConnectionStatus("disconnected");
        setError("Connection closed by server");
      });

      stream.on("error", (err) => {
        console.error("Stream error:", err);
        setConnectionStatus("error");
        setError(err.message || "Connection error");
      });

      setJoined(true);
    } catch (err) {
      console.error("Failed to join:", err);
      setError(err.message || "Failed to join room");
      setConnectionStatus("error");
    }
  };


  const handleSend = (text) => {
    console.log("Sending message:", text);
    const chat = new ChatMessage();
    chat.setRoomId(roomId);
    chat.setUserId(userId);
    chat.setText(text);
    chat.setClientTs(Date.now());

    // Use the new sendMessage unary call instead of streaming
    client.sendMessage(chat, {}, (err, response) => {
      if (err) {
        console.error("Error sending message:", err);
        setError("Failed to send message: " + err.message);
      } else {
        console.log("Message sent successfully:", response?.toObject());
      }
    });
  };

  const handleLeave = () => {
    if (streamRef.current) {
      streamRef.current.cancel();
      streamRef.current = null;
    }
    setJoined(false);
    setMessages([]);
    setConnectionStatus("disconnected");
    setError(null);
  };

  return (
    <div className="h-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
      {!joined ? (
        <div className="p-8 bg-slate-800 rounded-xl shadow-2xl w-96 border border-slate-700">
          <h1 className="text-2xl font-bold mb-6 text-center text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-400">
            Game Lobby
          </h1>
          <input
            className="w-full mb-3 p-3 rounded-lg bg-slate-700 border border-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
            placeholder="Your name"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            onKeyPress={(e) => e.key === "Enter" && handleJoin()}
          />
          <input
            className="w-full mb-4 p-3 rounded-lg bg-slate-700 border border-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
            placeholder="Room ID"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            onKeyPress={(e) => e.key === "Enter" && handleJoin()}
          />
          {error && (
            <div className="mb-4 p-3 bg-red-900/50 border border-red-700 rounded-lg text-sm text-red-200">
              {error}
            </div>
          )}
          <button
            className="w-full py-3 bg-gradient-to-r from-indigo-600 to-purple-600 rounded-lg hover:from-indigo-500 hover:to-purple-500 font-semibold transition transform hover:scale-105 shadow-lg"
            onClick={handleJoin}
            disabled={connectionStatus === "connecting"}
          >
            {connectionStatus === "connecting" ? "Joining..." : "Join Room"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col w-full max-w-3xl h-[85vh] bg-slate-800 rounded-xl overflow-hidden shadow-2xl border border-slate-700">
          {/* Header */}
          <div className="flex items-center justify-between p-4 bg-slate-900 border-b border-slate-700">
            <div>
              <h2 className="text-lg font-bold text-indigo-400">Room: {roomId}</h2>
              <p className="text-xs text-slate-400">Logged in as {userId}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className={`flex items-center gap-2 text-sm ${
                connectionStatus === "connected" ? "text-green-400" :
                connectionStatus === "connecting" ? "text-yellow-400" :
                "text-red-400"
              }`}>
                <div className={`w-2 h-2 rounded-full ${
                  connectionStatus === "connected" ? "bg-green-400 animate-pulse" :
                  connectionStatus === "connecting" ? "bg-yellow-400 animate-pulse" :
                  "bg-red-400"
                }`}></div>
                {connectionStatus}
              </div>
              <button
                onClick={handleLeave}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded-lg text-sm font-semibold transition"
              >
                Leave
              </button>
            </div>
          </div>

          {/* Error banner */}
          {error && (
            <div className="p-3 bg-red-900/50 border-b border-red-700 text-sm text-red-200">
              {error}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="flex items-center justify-center h-full text-slate-500">
                <p>No messages yet. Start the conversation!</p>
              </div>
            ) : (
              messages.map((m, i) => (
                <MessageBubble key={i} message={m} currentUser={userId} />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <MessageInput onSend={handleSend} disabled={connectionStatus !== "connected"} />
        </div>
      )}
    </div>
  );
}

function MessageBubble({ message, currentUser }) {
  const isOwnMessage = message.sender === currentUser;
  const isSystemMessage = ["USER_JOINED", "USER_LEFT", "PRESENCE_SNAPSHOT", "SYSTEM"].includes(message.type);

  if (isSystemMessage) {
    return (
      <div className="flex justify-center">
        <div className="px-4 py-2 bg-slate-700/50 rounded-full text-xs text-slate-300">
          {message.text || `${message.type}`}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex ${isOwnMessage ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[70%] rounded-lg p-3 ${
          isOwnMessage
            ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white"
            : "bg-slate-700 text-white"
        }`}
      >
        {!isOwnMessage && (
          <p className="text-xs font-semibold mb-1 text-indigo-300">{message.sender}</p>
        )}
        <p className="break-words">{message.text}</p>
      </div>
    </div>
  );
}

function MessageInput({ onSend, disabled }) {
  const [text, setText] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (text.trim() && !disabled) {
      onSend(text);
      setText("");
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-center gap-2 p-4 border-t border-slate-700 bg-slate-900"
    >
      <input
        className="flex-1 p-3 bg-slate-800 text-white rounded-lg border border-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:opacity-50 disabled:cursor-not-allowed"
        placeholder={disabled ? "Connecting..." : "Type a message..."}
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
      />
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 rounded-lg font-semibold transition transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
      >
        Send
      </button>
    </form>
  );
}
