import React, { useEffect, useState } from "react";
import { LoadingOverlay } from "../components/LoadingOverlay";
import axios from "axios";
import { Save, AlertTriangle, RefreshCw, CheckCircle2, Unlock } from "lucide-react";

interface Properties {
  [key: string]: string;
}

const COMMON_PROPERTIES = [
  { key: "online-mode", type: "boolean", label: "Online Mode (Premium)" },
  { key: "pvp", type: "boolean", label: "Player vs Player (PvP)" },
  { key: "hardcore", type: "boolean", label: "Hardcore" },
  { key: "allow-flight", type: "boolean", label: "Allow Flight" },
  { key: "enable-command-block", type: "boolean", label: "Enable Command Blocks" },
  { key: "gamemode", type: "select", options: ["survival", "creative", "adventure", "spectator"], label: "Game Mode" },
  { key: "difficulty", type: "select", options: ["peaceful", "easy", "normal", "hard"], label: "Difficulty" },
  { key: "max-players", type: "number", label: "Max Players" },
  { key: "motd", type: "text", label: "MOTD (Message of the Day)" },
  { key: "view-distance", type: "number", label: "View Distance" }
];

const BOOLEAN_KEYS = new Set(COMMON_PROPERTIES.filter((p) => p.type === "boolean").map((p) => p.key));

export default function ServerProperties({ serverId }: { serverId: string }) {
  const [properties, setProperties] = useState<Properties>({});
  const [originalContent, setOriginalContent] = useState<string>("");
  const [exists, setExists] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const parseProperties = (content: string): Properties => {
    const lines = content.split(/\r?\n/);
    const parsed: Properties = {};
    for (const line of lines) {
      if (line.trim().startsWith("#") || !line.trim()) continue;
      const index = line.indexOf("=");
      if (index === -1) continue;
      const key = line.substring(0, index).trim();
      const rawVal = line.substring(index + 1).trim();
      parsed[key] = BOOLEAN_KEYS.has(key.toLowerCase()) ? rawVal.toLowerCase() : rawVal;
    }
    return parsed;
  };

  const loadProperties = async () => {
    try {
      setLoading(true);
      const [fileRes, serverRes] = await Promise.all([
        axios.get(`/api/servers/${serverId}/files?path=server.properties`),
        axios.get(`/api/servers/${serverId}`).catch(() => ({ data: null }))
      ]);

      if (fileRes.data.isFile) {
        const content = String(fileRes.data.content || "");
        setOriginalContent(content);
        const parsed = parseProperties(content);

        // Fallback online-mode to server.cracked only if missing from server.properties
        if (parsed["online-mode"] === undefined && serverRes.data) {
          parsed["online-mode"] = serverRes.data.cracked ? "false" : "true";
        }

        setProperties(parsed);
        setExists(true);
      } else {
        setExists(false);
      }
    } catch (e) {
      setExists(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProperties();
  }, [serverId]);

  const serializeProperties = (currentProps: Properties, originalText: string): string => {
    const lines = originalText.split(/\r?\n/);
    const updatedKeys = new Set<string>();

    const updatedLines = lines.map((line) => {
      if (line.trim().startsWith("#") || !line.trim()) return line;
      const index = line.indexOf("=");
      if (index === -1) return line;
      const key = line.substring(0, index).trim();

      if (currentProps[key] !== undefined) {
        updatedKeys.add(key);
        const normalized = BOOLEAN_KEYS.has(key.toLowerCase())
          ? (String(currentProps[key]).toLowerCase() === "true" ? "true" : "false")
          : currentProps[key];
        return `${key}=${normalized}`;
      }
      return line;
    });

    for (const [key, value] of Object.entries(currentProps)) {
      if (!updatedKeys.has(key)) {
        const normalized = BOOLEAN_KEYS.has(key.toLowerCase())
          ? (String(value).toLowerCase() === "true" ? "true" : "false")
          : value;
        updatedLines.push(`${key}=${normalized}`);
      }
    }

    return updatedLines.join("\n");
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      setNotice(null);
      const newContent = serializeProperties(properties, originalContent);
      await axios.post(`/api/servers/${serverId}/files/save`, {
        filePath: "server.properties",
        content: newContent
      });
      setOriginalContent(newContent);
      setNotice({
        type: "success",
        message: "Properties saved. Restart the server to apply changes — your settings will persist."
      });
    } catch (e) {
      setNotice({ type: "error", message: "Failed to save properties. Please try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChange = (key: string, value: string) => {
    setProperties((prev) => ({ ...prev, [key]: value }));
    if (notice) setNotice(null);
  };

  const isCrackedEnabled = String(properties["online-mode"] ?? "true").toLowerCase() === "false";

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <RefreshCw className="w-5 h-5 text-zinc-400 animate-spin" />
      </div>
    );
  }

  if (!exists) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-5 text-center">
        <AlertTriangle className="w-12 h-12 text-amber-500 mb-4 opacity-80" />
        <h3 className="text-lg font-semibold text-foreground mb-2">server.properties Not Found</h3>
        <p className="text-zinc-400 text-sm max-w-md">
          The property file does not exist yet. Please start the server at least once to generate server.properties.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar p-4 md:p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-display font-semibold text-white tracking-tight">Properties</h2>
            <p className="text-zinc-400 text-sm mt-1">Configure server rules and settings. Changes are preserved on restart.</p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2.5 bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-sm rounded-xl transition-colors flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Save className="w-4 h-4 mr-2" />
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>

        {notice && (
          <div
            className={`mb-5 px-4 py-3 rounded-xl border text-sm flex items-center gap-2.5 ${
              notice.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                : "bg-red-500/10 border-red-500/25 text-red-300"
            }`}
          >
            {notice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
        )}

        {/* Dedicated Cracked Mode toggle synced with online-mode */}
        <div
          onClick={() => handleChange("online-mode", isCrackedEnabled ? "true" : "false")}
          role="switch"
          aria-checked={isCrackedEnabled}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleChange("online-mode", isCrackedEnabled ? "true" : "false");
            }
          }}
          className={`mb-5 p-5 rounded-2xl border transition-colors cursor-pointer flex items-center justify-between gap-4 ${
            isCrackedEnabled
              ? "bg-red-500/[0.06] border-red-500/30 hover:border-red-500/45"
              : "bg-[#0c0c0f] border-white/[0.09] hover:border-white/[0.20]"
          }`}
        >
          <div>
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Unlock className={`w-4 h-4 ${isCrackedEnabled ? "text-red-400" : "text-zinc-400"}`} />
              <span>Cracked Mode</span>
              <span className={`text-xs font-normal ${isCrackedEnabled ? "text-red-300" : "text-zinc-500"}`}>
                {isCrackedEnabled ? "· Enabled (online-mode=false)" : "· Disabled (online-mode=true)"}
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Allow players without a premium Minecraft account to join. Turning this on sets online-mode=false and saves permanently.
            </p>
          </div>
          <button
            type="button"
            tabIndex={-1}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              isCrackedEnabled ? "bg-red-500" : "bg-zinc-700"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                isCrackedEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {COMMON_PROPERTIES.map((prop) => {
            const isTrue = String(properties[prop.key] ?? "").toLowerCase() === "true";
            return (
              <div
                key={prop.key}
                className="bg-[#0c0c0f] border border-white/[0.08] p-5 rounded-2xl hover:border-white/[0.16] transition-colors"
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <label className="text-xs font-medium text-zinc-200 block">{prop.label}</label>
                  {prop.type === "boolean" && (
                    <button
                      type="button"
                      onClick={() => handleChange(prop.key, isTrue ? "false" : "true")}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none cursor-pointer ${
                        isTrue ? "bg-emerald-500" : "bg-zinc-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          isTrue ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  )}
                </div>

                {prop.type === "select" && (
                  <select
                    value={properties[prop.key] || ""}
                    onChange={(e) => handleChange(prop.key, e.target.value)}
                    className="w-full text-sm"
                  >
                    {prop.options?.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                )}

                {prop.type === "number" && (
                  <input
                    type="number"
                    value={properties[prop.key] || ""}
                    onChange={(e) => handleChange(prop.key, e.target.value)}
                    className="w-full text-sm"
                  />
                )}

                {prop.type === "text" && (
                  <input
                    type="text"
                    value={properties[prop.key] || ""}
                    onChange={(e) => handleChange(prop.key, e.target.value)}
                    className="w-full text-sm"
                  />
                )}

                <p className="text-[11px] text-zinc-500 mt-2 font-mono">
                  {prop.key}={prop.type === "boolean" ? (isTrue ? "true" : "false") : (properties[prop.key] ?? "")}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-8">
          <h3 className="text-lg font-display font-semibold text-white tracking-tight mb-4">Advanced Properties</h3>
          <div className="bg-[#0c0c0f] border border-white/[0.08] rounded-2xl overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5">
              {Object.keys(properties)
                .filter((k) => !COMMON_PROPERTIES.find((cp) => cp.key === k))
                .map((key) => (
                  <div key={key} className="flex flex-col">
                    <label className="text-[11px] text-zinc-400 mb-1.5 font-mono">{key}</label>
                    <input
                      type="text"
                      value={properties[key]}
                      onChange={(e) => handleChange(key, e.target.value)}
                      className="w-full text-sm font-mono"
                    />
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
      {isSaving && <LoadingOverlay />}
    </div>
  );
}
