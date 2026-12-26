import React, { useEffect, useState } from "react";
import axios from "axios";
import {
  Network as NetworkIcon,
  Plus,
  Copy,
  Check,
  Star,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X
} from "lucide-react";

interface Allocation {
  id: string;
  ip: string;
  port: number;
  note: string;
  primary: boolean;
}

interface ServerNetworkProps {
  serverId: string;
  server?: any;
  onServerUpdated?: () => void;
}

export default function ServerNetwork({ serverId, server, onServerUpdated }: ServerNetworkProps) {
  const [host, setHost] = useState<string>("");
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [allocationLimit, setAllocationLimit] = useState<number>(0);
  const [canAssign, setCanAssign] = useState<boolean>(true);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Admin inline limit editor
  const [editingLimit, setEditingLimit] = useState<boolean>(false);
  const [limitDraft, setLimitDraft] = useState<string>("0");
  const [savingLimit, setSavingLimit] = useState<boolean>(false);

  // Assign form state
  const [showAssignForm, setShowAssignForm] = useState<boolean>(false);
  const [newPort, setNewPort] = useState<string>("");
  const [newIp, setNewIp] = useState<string>("0.0.0.0");
  const [newNote, setNewNote] = useState<string>("");
  const [isAssigning, setIsAssigning] = useState<boolean>(false);

  // Inline note editing state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>("");

  // Inline release confirmation state
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);

  const applyNetworkData = (data: any) => {
    setHost(data.host || "0.0.0.0");
    setAllocations(Array.isArray(data.allocations) ? data.allocations : []);
    const lim = typeof data.allocationLimit === "number" ? data.allocationLimit : 0;
    setAllocationLimit(lim);
    setLimitDraft(String(lim));
    setCanAssign(data.canAssign !== false);
    setIsAdmin(Boolean(data.isAdmin));
  };

  const loadNetwork = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`/api/servers/${serverId}/network`);
      applyNetworkData(res.data);
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.response?.data?.error || "Failed to load network allocations."
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNetwork();
  }, [serverId]);

  const handleCopy = (alloc: Allocation) => {
    const addr = `${host}:${alloc.port}`;
    navigator.clipboard.writeText(addr);
    setCopiedId(alloc.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setIsAssigning(true);
    try {
      const payload: { port?: number; ip?: string; note?: string } = {
        ip: newIp.trim() || "0.0.0.0",
        note: newNote.trim()
      };
      if (newPort.trim() !== "") {
        payload.port = Number(newPort.trim());
      }
      const res = await axios.post(`/api/servers/${serverId}/network`, payload);
      applyNetworkData(res.data);
      setShowAssignForm(false);
      setNewPort("");
      setNewNote("");
      setNewIp("0.0.0.0");
      setNotice({
        type: "success",
        message: `Assigned port ${res.data.allocation?.port}. Restart the server to bind the new port.`
      });
      onServerUpdated?.();
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.response?.data?.error || "Could not assign port allocation."
      });
    } finally {
      setIsAssigning(false);
    }
  };

  const startEditNote = (alloc: Allocation) => {
    setEditingNoteId(alloc.id);
    setNoteDraft(alloc.note || "");
    setConfirmReleaseId(null);
  };

  const saveNote = async (allocId: string) => {
    setBusyId(allocId);
    setNotice(null);
    try {
      const res = await axios.put(`/api/servers/${serverId}/network/${allocId}/note`, {
        note: noteDraft
      });
      applyNetworkData(res.data);
      setEditingNoteId(null);
      setNoteDraft("");
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.response?.data?.error || "Failed to update allocation note."
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSetPrimary = async (alloc: Allocation) => {
    setBusyId(alloc.id);
    setNotice(null);
    try {
      const res = await axios.post(`/api/servers/${serverId}/network/${alloc.id}/primary`);
      applyNetworkData(res.data);
      setNotice({
        type: "success",
        message: `Port ${alloc.port} is now primary. Restart the server to apply changes.`
      });
      onServerUpdated?.();
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.response?.data?.error || "Failed to set primary allocation."
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRelease = async (alloc: Allocation) => {
    if (confirmReleaseId !== alloc.id) {
      setConfirmReleaseId(alloc.id);
      setTimeout(() => {
        setConfirmReleaseId((prev) => (prev === alloc.id ? null : prev));
      }, 4000);
      return;
    }

    setBusyId(alloc.id);
    setNotice(null);
    setConfirmReleaseId(null);
    try {
      const res = await axios.delete(`/api/servers/${serverId}/network/${alloc.id}`);
      applyNetworkData(res.data);
      setNotice({
        type: "success",
        message: `Released port ${alloc.port}. Restart the server to update bindings.`
      });
      onServerUpdated?.();
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.response?.data?.error || "Failed to release allocation."
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLimit(true);
    setNotice(null);
    try {
      const parsed = Math.max(0, Math.min(1000, Math.floor(Number(limitDraft) || 0)));
      const res = await axios.put(`/api/servers/${serverId}/network/limit`, {
        allocationLimit: parsed
      });
      applyNetworkData(res.data);
      setEditingLimit(false);
      setNotice({
        type: "success",
        message: `Additional allocation limit set to ${parsed}.`
      });
      onServerUpdated?.();
    } catch (err: any) {
      setNotice({
        type: "error",
        message: err?.response?.data?.error || "Failed to update allocation limit."
      });
    } finally {
      setSavingLimit(false);
    }
  };

  const extraCount = Math.max(0, allocations.length - 1);

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 lg:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-display font-semibold text-white tracking-tight">Network</h1>
            <p className="text-sm text-zinc-400 mt-1">
              {allocationLimit > 0
                ? `${extraCount} of ${allocationLimit} additional allocations in use.`
                : extraCount === 0
                  ? "No additional allocations are allowed (limit: 0)."
                  : `${extraCount} additional ${extraCount === 1 ? "allocation" : "allocations"} in use (limit: 0).`}
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            {isAdmin && (
              editingLimit ? (
                <form onSubmit={handleSaveLimit} className="flex items-center gap-1.5 bg-[#0c0c0f] border border-white/[0.12] rounded-full pl-3 pr-1.5 py-1">
                  <span className="text-xs text-zinc-400 whitespace-nowrap">Limit</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    autoFocus
                    value={limitDraft}
                    onChange={(e) => setLimitDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setEditingLimit(false);
                        setLimitDraft(String(allocationLimit));
                      }
                    }}
                    className="!w-14 !px-1.5 !py-0.5 !h-7 !text-xs !rounded-md font-mono tabular-nums text-center"
                  />
                  <button
                    type="submit"
                    disabled={savingLimit}
                    className="px-2.5 py-1 rounded-full bg-zinc-200 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {savingLimit ? "..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLimit(false);
                      setLimitDraft(String(allocationLimit));
                    }}
                    className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                    aria-label="Cancel limit edit"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setLimitDraft(String(allocationLimit));
                    setEditingLimit(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0c0c0f] hover:bg-[#141418] border border-white/[0.10] text-zinc-300 hover:text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Limit:</span>
                  <span className="font-mono tabular-nums text-white">{allocationLimit}</span>
                </button>
              )
            )}
            <button
              type="button"
              disabled={!canAssign}
              title={!canAssign ? "Allocation limit reached. Ask an admin to increase the limit." : undefined}
              onClick={() => {
                setShowAssignForm((prev) => !prev);
                setNotice(null);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-zinc-200 hover:bg-white text-zinc-950 text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
            >
              {showAssignForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showAssignForm ? "Close" : canAssign ? "Assign" : "Limit Reached"}</span>
            </button>
          </div>
        </div>

        {/* Inline Notice */}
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

        {/* Inline Assign Form */}
        {showAssignForm && (
          <form
            onSubmit={handleAssign}
            className="mb-5 p-5 rounded-2xl bg-[#0c0c0f] border border-white/[0.10] space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="alloc-port" className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Port (optional)
                </label>
                <input
                  id="alloc-port"
                  type="number"
                  min={1024}
                  max={65535}
                  value={newPort}
                  onChange={(e) => setNewPort(e.target.value)}
                  placeholder="Auto-assign"
                  className="text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="alloc-ip" className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Bind IP
                </label>
                <input
                  id="alloc-ip"
                  type="text"
                  value={newIp}
                  onChange={(e) => setNewIp(e.target.value)}
                  placeholder="0.0.0.0"
                  className="text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="alloc-note" className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Note (optional)
                </label>
                <input
                  id="alloc-note"
                  type="text"
                  maxLength={120}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="e.g. Proxy, Geyser UDP, Voice chat"
                  className="text-sm"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowAssignForm(false)}
                className="px-4 py-2 rounded-xl border border-white/[0.10] text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isAssigning}
                className="px-4 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isAssigning ? "Assigning..." : "Assign Allocation"}
              </button>
            </div>
          </form>
        )}

        {/* Allocation List */}
        {loading ? (
          <div className="py-16 flex items-center justify-center">
            <RefreshCw className="w-5 h-5 text-zinc-400 animate-spin" />
          </div>
        ) : (
          <div className="space-y-3">
            {allocations.map((alloc) => {
              const isEditing = editingNoteId === alloc.id;
              const isBusy = busyId === alloc.id;
              const isConfirmingRelease = confirmReleaseId === alloc.id;
              const displayAddress = `${host || server?.ipAlias || "0.0.0.0"}:${alloc.port}`;

              return (
                <div
                  key={alloc.id}
                  className="bg-[#0c0c0f] hover:bg-[#101014] border border-white/[0.07] hover:border-white/[0.14] rounded-2xl px-5 py-4 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Left: Icon + Address + Meta */}
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-zinc-300 shrink-0">
                        <NetworkIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono tabular-nums text-[15px] font-semibold text-white truncate">
                            {displayAddress}
                          </span>
                          {alloc.primary && (
                            <span className="px-2 py-0.5 rounded-md bg-white/[0.10] border border-white/[0.12] text-[10px] font-semibold tracking-wider text-zinc-200 uppercase">
                              Primary
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 mt-1 flex items-center gap-2 flex-wrap">
                          <span className="truncate max-w-[260px]">{alloc.note || "No note"}</span>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span className="font-mono tabular-nums text-zinc-500">{alloc.ip}</span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-4 sm:gap-5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleCopy(alloc)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {copiedId === alloc.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingNoteId(null) : startEditNote(alloc))}
                        className="text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Note
                      </button>

                      {!alloc.primary && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSetPrimary(alloc)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Star className="w-3.5 h-3.5" />
                            <span>Primary</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRelease(alloc)}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                              isConfirmingRelease
                                ? "text-red-300 underline"
                                : "text-red-400 hover:text-red-300"
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{isConfirmingRelease ? "Confirm?" : "Release"}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Inline Note Editor */}
                  {isEditing && (
                    <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <input
                        type="text"
                        autoFocus
                        maxLength={120}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveNote(alloc.id);
                          if (e.key === "Escape") setEditingNoteId(null);
                        }}
                        placeholder="Add a note for this allocation (e.g. Proxy, Geyser UDP, Dynmap)"
                        className="text-sm flex-1"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="px-3.5 py-2 rounded-xl border border-white/[0.10] text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => saveNote(alloc.id)}
                          className="px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? "Saving..." : "Save Note"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
