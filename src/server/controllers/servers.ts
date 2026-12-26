import { Request, Response } from "express";
import { readJSON, writeJSON } from "../services/db.js";
import { createServerContainer, startContainer, stopContainer, restartContainer, deleteContainer, getContainerStatus, sendContainerCommand, attachContainerSocket, getContainerStats, syncMinecraftContainerEnv, ensureServerPropertiesKey } from "../services/docker.js";
import { createSftpUser, deleteSftpUser } from "../services/sftp.js";
import { logAudit } from "../services/auditLogger.js";
import crypto from "crypto";
import fs from "fs-extra";
import path from "path";
import { ZipArchive } from "archiver";
import extract from "extract-zip";

export const getServers = async (req: Request, res: Response) => {
  const user = (req as any).user;
  const servers = await readJSON("servers.json") || [];
  
  // Filter for normal users
  const userServers = user.role === "admin" || user.role === "owner" ? servers : servers.filter((s: any) => s.owner === user.id);

  // Update statuses
  const updatedServers = await Promise.all(userServers.map(async (server: any) => {
    if (server.containerId) {
      const status = await getContainerStatus(server.containerId, server.nodeId);
      server.status = status?.State?.Running ? "online" : "offline";
    }
    return server;
  }));

  res.json(updatedServers);
};

export const getServer = async (req: Request, res: Response) => {
  const { id } = req.params;
  const user = (req as any).user;
  const servers = await readJSON("servers.json") || [];
  const server = servers.find((s: any) => s.id === id);
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  if (user.role !== "admin" && user.role !== "owner" && server.owner !== user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const status = await getContainerStatus(server.containerId, server.nodeId);
  server.status = status?.State?.Running ? "online" : "offline";
  res.json(server);
};

export const getServerStats = async (req: Request, res: Response) => {
  const { id } = req.params;
  const user = (req as any).user;
  const servers = await readJSON("servers.json") || [];
  const server = servers.find((s: any) => s.id === id);
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  if (user.role !== "admin" && user.role !== "owner" && server.owner !== user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  if (server.containerId) {
    const stats = await getContainerStats(server.containerId, server.nodeId, server.id);
    // dynamically resolve status based on whether we have actual stats or not.
    // wait, getContainerStats returns startedAt if running.
    const isRunning = stats.startedAt !== null && stats.startedAt !== undefined;
    res.json({
      ...stats,
      limitRam: server.ram ? server.ram * 1024 : 1024,
      limitCpu: server.cpu || 100,
      limitDisk: server.disk ? server.disk * 1024 : 10240,
      status: isRunning ? "online" : "offline"
    });
  } else {
    res.json({ cpu: 0, ram: 0, disk: 0, netIn: 0, netOut: 0, startedAt: null, limitRam: server.ram ? server.ram * 1024 : 1024, limitCpu: server.cpu || 100, limitDisk: server.disk ? server.disk * 1024 : 10240, status: "offline" });
  }
};

export const createServer = async (req: Request, res: Response) => {
  const user = (req as any).user;
  if (user.role !== "admin" && user.role !== "owner") {
    return res.status(403).json({ error: "Only admins can create servers" });
  }
  const { 
    name, ram, port, version, theme, cpu, disk, owner, ipAlias, type, nodeId, motd, cracked, 
    eggId, startupCommand, dockerImage, stopCommand, mountDir, customEgg, allocationLimit,
    cpuModel, cpuVendor, vmUsername, vmPassword, vmHostname, osDistro, sshPort, guiMode, variables 
  } = req.body;
  if (!name || !ram || !port) {
    res.status(400).json({ error: "Missing required fields (name, ram, port)" });
    return;
  }

  let resolvedEgg: any = null;
  if (eggId) {
    const eggs = (await readJSON("eggs.json")) || [];
    resolvedEgg = eggs.find((e: any) => e.id === eggId);
  }

  const isLinuxOrVm =
    String(type || "").toUpperCase() === "LINUX" ||
    eggId === "egg-qemu-cloud-vm" ||
    Boolean(resolvedEgg?.category?.toLowerCase().includes("virtualization"));

  const id = crypto.randomUUID();
  const serverData = {
    id,
    name,
    owner: owner || user.id, // Support assigning owner at creation
    ram,
    cpu: cpu || 100,
    disk: disk || 10,
    port,
    allocationLimit: Math.max(0, Math.floor(Number(allocationLimit) || 0)),
    ipAlias: ipAlias || "",
    nodeId: nodeId || "local",
    type: resolvedEgg ? (resolvedEgg.name || type) : (type || "PAPER"),
    software: resolvedEgg ? resolvedEgg.name : (type || "PAPER"),
    version: version || (resolvedEgg?.versions?.[0] || "1.21.1"),
    theme: theme || "default",
    motd: motd || "",
    cracked: cracked === true || cracked === "true",
    eggId: eggId || (resolvedEgg ? resolvedEgg.id : null),
    eggName: resolvedEgg ? resolvedEgg.name : null,
    customEgg: Boolean(customEgg || resolvedEgg),
    dockerImage: (() => {
      const raw = dockerImage || resolvedEgg?.dockerImage || null;
      if (raw) {
        const lower = String(raw).toLowerCase();
        if (lower.includes("multi-vm") || lower.includes("hopingboyz") || lower.includes("cloud/multi-vm") || lower.includes("ghcr.io/cloud")) {
          return "ubuntu:22.04";
        }
      }
      return raw;
    })(),
    startupCommand: startupCommand || resolvedEgg?.startupCommand || null,
    stopCommand: stopCommand || resolvedEgg?.stopCommand || null,
    mountDir: mountDir || resolvedEgg?.mountDir || "/data",
    cpuModel: isLinuxOrVm ? (cpuModel || (resolvedEgg?.variables?.find((v: any) => v.env_variable === "CPU_MODEL")?.default_value) || null) : null,
    cpuVendor: isLinuxOrVm ? (cpuVendor || (resolvedEgg?.variables?.find((v: any) => v.env_variable === "CPU_VENDOR")?.default_value) || null) : null,
    vmUsername: isLinuxOrVm ? (vmUsername || (resolvedEgg?.variables?.find((v: any) => v.env_variable === "VM_USERNAME")?.default_value) || null) : null,
    vmPassword: isLinuxOrVm ? (vmPassword || (resolvedEgg?.variables?.find((v: any) => v.env_variable === "VM_PASSWORD")?.default_value) || null) : null,
    vmHostname: isLinuxOrVm ? (vmHostname || (resolvedEgg?.variables?.find((v: any) => v.env_variable === "VM_HOSTNAME")?.default_value) || null) : null,
    osDistro: isLinuxOrVm ? (osDistro || version || (resolvedEgg?.versions?.[0]) || null) : null,
    sshPort: isLinuxOrVm ? (sshPort || port || null) : null,
    guiMode: isLinuxOrVm && guiMode !== undefined ? Boolean(guiMode) : false,
    variables: variables || {},
    status: "installing",
    createdAt: new Date().toISOString(),
    containerId: null as string | null,
  };

  const servers = await readJSON("servers.json") || [];
  
  if (servers.find((s: any) => s.port == port)) {
    res.status(400).json({ error: "Port is already in use by another server." });
    return;
  }

  servers.push(serverData);
  await writeJSON("servers.json", servers);

  try {
    const containerId = await createServerContainer(serverData);
    serverData.containerId = containerId;
    serverData.status = "offline";
    await writeJSON("servers.json", Object.assign(servers, servers.map((s:any)=>s.id===id?serverData:s)));
    await createSftpUser(id).catch(e => console.error("SFTP user creation failed:", e));
    res.json(serverData);
  } catch (err: any) {
    console.error("Failed to create server container:", err);
    try {
      const currentServers = (await readJSON("servers.json")) || [];
      const cleaned = currentServers.filter((s: any) => s.id !== id);
      await writeJSON("servers.json", cleaned);
    } catch (cleanupErr) {
      console.warn("Failed to cleanup failed server entry:", cleanupErr);
    }
    res.status(500).json({ error: err.message || "Failed to create server container" });
  }
};

export const updateOwner = async (req: Request, res: Response) => {
  const user = (req as any).user;
  if (user.role !== "admin" && user.role !== "owner") {
    return res.status(403).json({ error: "Only admins can update owner" });
  }

  const { id } = req.params;
  const { owner } = req.body;

  if (!owner) return res.status(400).json({ error: "Owner required" });

  const servers = await readJSON("servers.json") || [];
  const server = servers.find((s: any) => s.id === id);

  if (!server) return res.status(404).json({ error: "Server not found" });

  server.owner = owner;
  await writeJSON("servers.json", servers);
  
  res.json({ success: true });
};

export const updateIpAlias = async (req: Request, res: Response) => {
  const user = (req as any).user;
  const { id } = req.params;
  const { ipAlias } = req.body;

  const servers = await readJSON("servers.json") || [];
  const server = servers.find((s: any) => s.id === id);

  if (!server) return res.status(404).json({ error: "Server not found" });

  if (user.role !== "admin" && user.role !== "owner" && server.owner !== user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  server.ipAlias = ipAlias;
  await writeJSON("servers.json", servers);
  
  res.json({ success: true });
};

export const deleteServer = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user = (req as any).user;
    
    let servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    
    if (!server) {
      return res.status(404).json({ error: "Server not found" });
    }

    if (user.role !== "admin" && user.role !== "owner") {
      return res.status(403).json({ error: "Only admins can delete servers" });
    }

    if (server.containerId) {
      await deleteContainer(server.containerId, server.nodeId);
    }
    
    servers = servers.filter((s: any) => s.id !== id);
    await writeJSON("servers.json", servers);
    
    // Remove files
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    try {
      await fs.remove(serverDir);
    } catch (e) {
      console.error("Failed to remove server directory", e);
    }
    
    await deleteSftpUser(id).catch(e => console.error("SFTP user deletion failed:", e));
    
    await logAudit({
      req,
      action: "SERVER_DELETE",
      serverId: id,
      serverName: server.name,
      details: `Server "${server.name}" was permanently deleted by admin`
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

export const startServer = async (req: Request, res: Response) => {
  const { id } = req.params;
  let serverName = id;
  try {
    const servers = await readJSON("servers.json") || [];
    
    const server = servers.find((s: any) => s.id === id);
    if (!server || !server.containerId) {
      return res.status(404).json({ error: "Not found" });
    }
    serverName = server.name || id;
    if (server.suspended) {
      return res.status(403).json({ error: "Server is suspended" });
    }

    try {
      const io = req.app.get("io");
      if (io) io.to(`server_${id}`).emit("clear_logs");

      const envSync = await syncMinecraftContainerEnv(server);
      if (envSync.cracked !== undefined && server.cracked !== envSync.cracked) {
        server.cracked = envSync.cracked;
      }
      if (envSync.recreated && envSync.containerId) {
        server.containerId = envSync.containerId;
      }
      if (envSync.recreated || envSync.cracked !== undefined) {
        await writeJSON("servers.json", servers);
      }

      await startContainer(server.containerId, server.nodeId);
    } catch (startErr: any) {
      if (startErr.statusCode === 404 || (startErr.message && startErr.message.toLowerCase().includes("no such container"))) {
        console.log(`Container missing for server ${server.id}. Recreating...`);
        server.containerId = await createServerContainer(server);
        await writeJSON("servers.json", servers);
        await startContainer(server.containerId, server.nodeId);
      } else {
        throw startErr;
      }
    }
    await attachContainerSocket(server.containerId, server.id, server.nodeId);

    await logAudit({
      req,
      action: "SERVER_START",
      serverId: id,
      serverName,
      details: `Server "${serverName}" was started`,
      status: "success"
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error("Start server error:", err);
    await logAudit({
      req,
      action: "SERVER_START",
      serverId: id,
      serverName,
      details: `Failed to start server "${serverName}": ${err.message || "Unknown error"}`,
      status: "failed"
    });
    res.status(500).json({ error: err.message || "Failed to start server" });
  }
};

export const stopServer = async (req: Request, res: Response) => {
  const { id } = req.params;
  let serverName = id;
  try {
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server || !server.containerId) {
      return res.status(404).json({ error: "Not found" });
    }
    serverName = server.name || id;
    try {
      await stopContainer(server.containerId, server.nodeId);
    } catch (stopErr: any) {
      if (stopErr.statusCode === 404 || (stopErr.message && stopErr.message.toLowerCase().includes("no such container"))) {
        console.log(`Container already missing for server ${server.id}. Assuming stopped.`);
      } else {
        throw stopErr;
      }
    }

    await logAudit({
      req,
      action: "SERVER_STOP",
      serverId: id,
      serverName,
      details: `Server "${serverName}" was stopped`,
      status: "success"
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error("Stop server error:", err);
    await logAudit({
      req,
      action: "SERVER_STOP",
      serverId: id,
      serverName,
      details: `Failed to stop server "${serverName}": ${err.message || "Unknown error"}`,
      status: "failed"
    });
    res.status(500).json({ error: err.message || "Failed to stop server" });
  }
};

export const restartServer = async (req: Request, res: Response) => {
  const { id } = req.params;
  let serverName = id;
  try {
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server || !server.containerId) {
      return res.status(404).json({ error: "Not found" });
    }
    serverName = server.name || id;
    try {
      const io = req.app.get("io");
      if (io) io.to(`server_${id}`).emit("clear_logs");

      const envSync = await syncMinecraftContainerEnv(server);
      if (envSync.cracked !== undefined && server.cracked !== envSync.cracked) {
        server.cracked = envSync.cracked;
      }
      if (envSync.recreated && envSync.containerId) {
        server.containerId = envSync.containerId;
        await writeJSON("servers.json", servers);
        await startContainer(server.containerId, server.nodeId);
      } else {
        if (envSync.cracked !== undefined) {
          await writeJSON("servers.json", servers);
        }
        await restartContainer(server.containerId, server.nodeId);
      }
    } catch (startErr: any) {
      if (startErr.statusCode === 404 || (startErr.message && startErr.message.toLowerCase().includes("no such container"))) {
        console.log(`Container missing for server ${server.id}. Recreating...`);
        server.containerId = await createServerContainer(server);
        await writeJSON("servers.json", servers);
        await startContainer(server.containerId, server.nodeId);
      } else {
        throw startErr;
      }
    }
    await attachContainerSocket(server.containerId, server.id, server.nodeId);

    await logAudit({
      req,
      action: "SERVER_RESTART",
      serverId: id,
      serverName,
      details: `Server "${serverName}" was restarted`,
      status: "success"
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error("Restart server error:", err);
    await logAudit({
      req,
      action: "SERVER_RESTART",
      serverId: id,
      serverName,
      details: `Failed to restart server "${serverName}": ${err.message || "Unknown error"}`,
      status: "failed"
    });
    res.status(500).json({ error: err.message || "Failed to restart server" });
  }
};

export const sendCommand = async (req: Request, res: Response) => {
  
  try {
    const { id } = req.params;
    const { command } = req.body;
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server || !server.containerId) {
      return res.status(404).json({ error: "Not found" });
    }
    await sendContainerCommand(server.containerId, command, server.nodeId, server);
    res.json({ success: true });
  } catch (err: any) {
    console.error("Command error:", err);
    res.status(500).json({ error: err.message || "Failed to send command" });
  }
};

export const changeServerVersion = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { version, type } = req.body;
    const user = (req as any).user;
    
    if (!version) return res.status(400).json({ error: "Version is required" });
    
    let servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    
    if (!server) {
      return res.status(404).json({ error: "Server not found" });
    }

    if (user.role !== "admin" && user.role !== "owner" && server.owner !== user.id) {
      return res.status(403).json({ error: "Only admins or owners can change version" });
    }

    if (server.containerId) {
      const status = await getContainerStatus(server.containerId, server.nodeId);
      if (status?.State?.Running) {
        return res.status(400).json({ error: "Server must be stopped before changing version. Please stop the server first." });
      }
      // Delete old container
      await deleteContainer(server.containerId, server.nodeId);
    }
    
    // Automatically delete config files to avoid issues when switching versions/types
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    const filesToDelete = [
      "paper-global.yml", "paper-world-defaults.yml", "paper.yml",
      "config/paper-global.yml", "config/paper-world-defaults.yml",
      "world/data/random_sequences.dat"
    ];
    
    for (const file of filesToDelete) {
      const filePath = path.join(serverDir, file);
      try {
        if (await fs.pathExists(filePath)) {
          await fs.remove(filePath);
        }
      } catch (e) {
        console.error(`Failed to delete ${file}`, e);
      }
    }
    
    server.version = version;
    if (type) {
      server.type = type;
    }
    // Recreate container with new version env
    const newContainerId = await createServerContainer(server);
    server.containerId = newContainerId;
    
    await writeJSON("servers.json", servers);
    
    res.json({ success: true, version, type: server.type });
  } catch (err: any) {
    console.error("Change version error", err);
    res.status(500).json({ error: err.message });
  }
};

// File manager basics
export const getFiles = async (req: Request, res: Response) => {
  const { id } = req.params;
  const dirPath = req.query.path ? String(req.query.path) : "/";
  const targetPath = path.join(process.cwd(), ".data", "servers", id, dirPath);
  
  if (( !targetPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }

  try {
    const stats = await fs.stat(targetPath).catch(() => null);
    if (!stats) {
      // Return empty if not found
      return res.json([]);
    }
    if (stats.isFile()) {
       const content = await fs.readFile(targetPath, "utf-8");
       return res.json({ isFile: true, content });
    }
    const files = await fs.readdir(targetPath, { withFileTypes: true });
    res.json(files.map(f => ({
      name: f.name,
      isDirectory: f.isDirectory(),
      size: f.isDirectory() ? 0 : fs.statSync(path.join(targetPath, f.name)).size,
      mtime: fs.statSync(path.join(targetPath, f.name)).mtime
    })));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

export const uploadFile = async (req: Request, res: Response) => {
  const { id } = req.params;
  const dirPath = req.body.path || "/";
  const targetPath = path.join(process.cwd(), ".data", "servers", id, dirPath);
  
  if (req.file) {
    await fs.ensureDir(targetPath);
    await fs.move(req.file.path, path.join(targetPath, req.file.originalname), { overwrite: true });
  }
  res.json({ success: true });
};

export const deleteFile = async (req: Request, res: Response) => {
  const { id } = req.params;
  const filePaths = req.body.paths || (req.body.path ? [req.body.path] : []);
  
  try {
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    const serverName = server?.name || id;

    for (const filePath of filePaths) {
      const targetPath = path.join(process.cwd(), ".data", "servers", id, filePath);
      
      if (( !targetPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
        return res.status(403).json({ error: "Invalid path" });
      }
      
      await fs.remove(targetPath);
    }

    if (filePaths.length > 0) {
      const summaryMsg = filePaths.length === 1
        ? `Deleted file "${filePaths[0]}" on server "${serverName}"`
        : `Deleted ${filePaths.length} file(s) [${filePaths.slice(0, 3).join(", ")}${filePaths.length > 3 ? "..." : ""}] on server "${serverName}"`;

      await logAudit({
        req,
        action: "FILE_DELETE",
        serverId: id,
        serverName,
        details: summaryMsg,
        metadata: { paths: filePaths, count: filePaths.length },
        status: "success"
      });
    }

    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
};

export const zipFiles = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { dirPath, fileNames, outputName } = req.body;
  
  const baseDir = path.join(process.cwd(), ".data", "servers", id, dirPath);
  const outZipPath = path.join(baseDir, outputName || "archive.zip");

  if (( !baseDir.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && baseDir !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }

  try {
    const output = fs.createWriteStream(outZipPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });

    output.on("close", () => {
      res.json({ success: true, filename: outputName || "archive.zip" });
    });

    archive.on("error", (err: any) => {
      console.error("Archive error:", err);
      if (!res.headersSent) res.status(500).json({ error: err.message });
    });

    archive.pipe(output);

    for (const name of fileNames) {
      const filePath = path.join(baseDir, name);
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) {
        archive.directory(filePath, name);
      } else {
        archive.file(filePath, { name });
      }
    }

    await archive.finalize();
  } catch (e: any) {
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
};

export const renameFile = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { oldPath, newPath } = req.body;

  const targetOldPath = path.join(process.cwd(), ".data", "servers", id, oldPath);
  const targetNewPath = path.join(process.cwd(), ".data", "servers", id, newPath);

  if (( !targetOldPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetOldPath !== path.join(process.cwd(), '.data', 'servers', id) ) ||
      ( !targetNewPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetNewPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }

  try {
    await fs.rename(targetOldPath, targetNewPath);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
}

export const downloadFile = async (req: Request, res: Response) => {
  const { id } = req.params;
  let rawPaths: string[] = [];
  if (req.query.paths) {
    rawPaths = Array.isArray(req.query.paths) ? (req.query.paths as string[]) : String(req.query.paths).split(",");
  } else if (req.query.path) {
    rawPaths = [String(req.query.path)];
  }

  if (rawPaths.length === 0) {
    return res.status(400).json({ error: "No path specified" });
  }

  const serverBaseDir = path.join(process.cwd(), ".data", "servers", id);

  try {
    if (rawPaths.length === 1) {
      const singlePath = rawPaths[0];
      const targetPath = path.join(serverBaseDir, singlePath);

      if (( !targetPath.startsWith(serverBaseDir + path.sep) && targetPath !== serverBaseDir )) {
        return res.status(403).json({ error: "Invalid path" });
      }

      const stat = await fs.stat(targetPath);
      if (!stat.isDirectory()) {
        return res.download(targetPath, path.basename(targetPath));
      }
    }

    // Multiple items OR a single directory -> stream as ZIP
    const zipName = rawPaths.length === 1 
      ? `${path.basename(rawPaths[0]) || "folder"}.zip`
      : `download-${Date.now()}.zip`;

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);

    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on("error", (err: any) => {
      if (!res.headersSent) res.status(500).json({ error: err.message });
    });
    archive.pipe(res);

    for (const relPath of rawPaths) {
      const targetPath = path.join(serverBaseDir, relPath);
      if (( !targetPath.startsWith(serverBaseDir + path.sep) && targetPath !== serverBaseDir )) continue;
      const itemName = path.basename(targetPath);
      const stat = await fs.stat(targetPath).catch(() => null);
      if (!stat) continue;

      if (stat.isDirectory()) {
        archive.directory(targetPath, itemName);
      } else {
        archive.file(targetPath, { name: itemName });
      }
    }

    await archive.finalize();
  } catch (e: any) {
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
};

export const unzipFile = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { path: filePath } = req.body;

  const targetPath = path.join(process.cwd(), ".data", "servers", id, filePath);
  
  if (( !targetPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }

  try {
    const destDir = path.dirname(targetPath);
    await extract(targetPath, { dir: destDir });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
};


export const createFile = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { filePath } = req.body;
  const targetPath = path.join(process.cwd(), ".data", "servers", id, filePath);
  if (( !targetPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }
  try {
    await fs.ensureDir(path.dirname(targetPath));
    await fs.writeFile(targetPath, "", "utf-8");
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
};

export const createDirectory = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { filePath } = req.body;
  const targetPath = path.join(process.cwd(), ".data", "servers", id, filePath);
  if (( !targetPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }
  try {
    await fs.mkdir(targetPath, { recursive: true });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
};

export const saveFileContent = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { filePath, content } = req.body;

  const targetPath = path.join(process.cwd(), ".data", "servers", id, filePath);

  if (( !targetPath.startsWith(path.join(process.cwd(), '.data', 'servers', id) + path.sep) && targetPath !== path.join(process.cwd(), '.data', 'servers', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }

  try {
    await fs.writeFile(targetPath, content, "utf-8");

    // Keep servers.json cracked & motd fields synced whenever server.properties is saved
    if (path.basename(String(filePath || "")).toLowerCase() === "server.properties" && typeof content === "string") {
      try {
        const servers = (await readJSON("servers.json")) || [];
        const server = servers.find((s: any) => s.id === id);
        if (server) {
          let changed = false;
          for (const rawLine of content.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#")) continue;
            const eqIdx = line.indexOf("=");
            if (eqIdx === -1) continue;
            const key = line.slice(0, eqIdx).trim().toLowerCase();
            const val = line.slice(eqIdx + 1).trim();
            if (key === "online-mode") {
              const nextCracked = val.toLowerCase() === "false";
              if (server.cracked !== nextCracked) {
                server.cracked = nextCracked;
                changed = true;
              }
            } else if (key === "motd") {
              if (server.motd !== val) {
                server.motd = val;
                changed = true;
              }
            }
          }
          if (changed) {
            await writeJSON("servers.json", servers);
          }
        }
      } catch (syncErr) {
        console.warn("Failed to sync server.properties metadata to servers.json:", syncErr);
      }
    }

    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
}

export const getBackups = async (req: Request, res: Response) => {
  const { id } = req.params;
  const backupsDir = path.join(process.cwd(), ".data", "backups", id);
  await fs.ensureDir(backupsDir);

  try {
    const files = await fs.readdir(backupsDir);
    const backups = [];
    for (const file of files) {
      if (file.endsWith(".zip")) {
        const stats = await fs.stat(path.join(backupsDir, file));
        backups.push({
          filename: file,
          size: stats.size,
          createdAt: stats.birthtime,
        });
      }
    }
    backups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    res.json(backups);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
};

export const createBackup = async (req: Request, res: Response) => {
  const { id } = req.params;
  const serverDir = path.join(process.cwd(), ".data", "servers", id);
  const backupsDir = path.join(process.cwd(), ".data", "backups", id);
  await fs.ensureDir(backupsDir);

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `backup-${timestamp}.zip`;
  const backupPath = path.join(backupsDir, filename);

  try {
    const serverExists = await fs.pathExists(serverDir);
    if (!serverExists) {
       await fs.ensureDir(serverDir); // ensure it acts properly if empty
    }

    const output = fs.createWriteStream(backupPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });

    output.on("close", () => {
      if (!res.headersSent) res.json({ success: true, filename });
    });

    archive.on("error", (err: any) => {
      console.error("Archive error:", err);
      if (!res.headersSent) res.status(500).json({ error: err.message });
    });

    archive.pipe(output);
    archive.directory(serverDir, false);
    await archive.finalize();
  } catch (e: any) {
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
};

export const downloadBackup = async (req: Request, res: Response) => {
  const { id, filename } = req.params;
  const backupPath = path.join(process.cwd(), ".data", "backups", id, filename);

  // basic path traversal prevention
  if (( !backupPath.startsWith(path.join(process.cwd(), '.data', 'backups', id) + path.sep) && backupPath !== path.join(process.cwd(), '.data', 'backups', id) )) {
    return res.status(403).send("Invalid path");
  }

  if (await fs.pathExists(backupPath)) {
    res.download(backupPath);
  } else {
    res.status(404).send("Backup not found");
  }
};

export const deleteBackup = async (req: Request, res: Response) => {
  const { id, filename } = req.params;
  const backupPath = path.join(process.cwd(), ".data", "backups", id, filename);

  if (( !backupPath.startsWith(path.join(process.cwd(), '.data', 'backups', id) + path.sep) && backupPath !== path.join(process.cwd(), '.data', 'backups', id) )) {
    return res.status(403).json({ error: "Invalid path" });
  }

  try {
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    const serverName = server?.name || id;

    await fs.remove(backupPath);

    await logAudit({
      req,
      action: "BACKUP_DELETE",
      serverId: id,
      serverName,
      details: `Deleted backup "${filename}" for server "${serverName}"`,
      status: "success"
    });

    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
};
export const installPlugin = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { source, pluginId, pluginName } = req.body;
  
  // Allow direct downloadUrl fallback for backward compatibility
  if (req.body.downloadUrl) {
     try {
        const serverDir = path.join(process.cwd(), ".data", "servers", id);
        const pluginsDir = path.join(serverDir, "plugins");
        await fs.ensureDir(pluginsDir);
        const filePath = path.join(pluginsDir, req.body.filename);
        if (req.body.downloadUrl === 'dummy') {
          await fs.writeFile(filePath, '');
        } else {
          const axios = (await import("axios")).default;
          const response = await axios({ url: req.body.downloadUrl, method: 'GET', responseType: 'stream' });
          const writer = fs.createWriteStream(filePath);
          response.data.pipe(writer);
          await new Promise<void>((resolve, reject) => { writer.on('finish', resolve); writer.on('error', reject); });
        }
        return res.json({ success: true, message: "Plugin installed successfully" });
     } catch(e) {
        return res.status(500).json({ error: "Failed to install plugin" });
     }
  }

  if (!source || !pluginId || !pluginName) {
    return res.status(400).json({ error: "Missing source, pluginId, or pluginName" });
  }

  try {
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    const pluginsDir = path.join(serverDir, "plugins");
    await fs.ensureDir(pluginsDir);
    
    let downloadUrl = null;
    let filename = `${pluginName.replace(/[^a-zA-Z0-9]/g, '_')}.jar`;
    const axios = (await import("axios")).default;

    const resolveGithubRelease = async (extUrl: string) => {
      if (extUrl.includes('github.com') && extUrl.includes('/releases/')) {
        let apiUrl = null;
        const match = extUrl.match(/github\.com\/([^\/]+)\/([^\/]+)\/releases\/tag\/([^\/]+)/);
        if (match) {
          apiUrl = `https://api.github.com/repos/${match[1]}/${match[2]}/releases/tags/${match[3]}`;
        } else {
          const matchLatest = extUrl.match(/github\.com\/([^\/]+)\/([^\/]+)\/releases\/latest/);
          if (matchLatest) {
            apiUrl = `https://api.github.com/repos/${matchLatest[1]}/${matchLatest[2]}/releases/latest`;
          }
        }
        if (apiUrl) {
          try {
            const ghRes = await axios.get(apiUrl);
            if (ghRes.data && ghRes.data.assets) {
              const jarAsset = ghRes.data.assets.find((a: any) => a.name.endsWith('.jar'));
              if (jarAsset) {
                return { url: jarAsset.browser_download_url, filename: jarAsset.name };
              }
            }
          } catch(e) {
            console.error('GitHub API error:', e);
          }
        }
      }
      return null;
    };

    if (source === 'modrinth') {
      const verRes = await axios.get(`https://api.modrinth.com/v2/project/${pluginId}/version`);
      if (verRes.data && verRes.data.length > 0) {
        const file = verRes.data[0].files.find((f: any) => f.primary) || verRes.data[0].files[0];
        if (file) {
           downloadUrl = file.url;
           filename = file.filename || filename;
        }
      }
    } else if (source === 'spigot') {
       const apiRes = await axios.get(`https://api.spiget.org/v2/resources/${pluginId}`);
       if (apiRes.data && apiRes.data.file) {
         if (apiRes.data.file.type === 'external' && apiRes.data.file.externalUrl) {
           const extUrl = apiRes.data.file.externalUrl;
           const ghAsset = await resolveGithubRelease(extUrl);
           if (ghAsset) {
             downloadUrl = ghAsset.url;
             filename = ghAsset.filename;
           }
           if (!downloadUrl) {
             return res.status(400).json({ error: "This plugin must be downloaded externally from: " + extUrl });
           }
         } else {
           downloadUrl = `https://api.spiget.org/v2/resources/${pluginId}/download`;
         }
       } else {
         downloadUrl = `https://api.spiget.org/v2/resources/${pluginId}/download`;
       }
    } else if (source === 'hangar') {
       const [owner, slug] = pluginId.split('/');
       const verRes = await axios.get(`https://hangar.papermc.io/api/v1/projects/${owner}/${slug}/versions`);
       if (verRes.data && verRes.data.result && verRes.data.result.length > 0) {
         const version = verRes.data.result[0];
         const download = version.downloads.PAPER || Object.values(version.downloads)[0];
         if (download && (download as any).downloadUrl) {
            downloadUrl = (download as any).downloadUrl;
            if ((download as any).fileInfo && (download as any).fileInfo.name) {
                filename = (download as any).fileInfo.name;
            }
         } else if (download && (download as any).externalUrl) {
            const extUrl = (download as any).externalUrl;
            const ghAsset = await resolveGithubRelease(extUrl);
            if (ghAsset) {
              downloadUrl = ghAsset.url;
              filename = ghAsset.filename;
            } else {
              return res.status(400).json({ error: "This plugin must be downloaded externally from: " + extUrl });
            }
         }
       }
    }

    if (!downloadUrl) {
      return res.status(404).json({ error: "Could not find a valid download URL for this plugin." });
    }

    const filePath = path.join(pluginsDir, filename);
    const response = await axios({
      url: downloadUrl,
      method: 'GET',
      responseType: 'stream',
      headers: {
         'User-Agent': 'React-Minecraft-Panel/1.0'
      }
    });

    const writer = fs.createWriteStream(filePath);
    response.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    res.json({ success: true, message: "Plugin installed successfully" });
  } catch (error: any) {
    console.error("Plugin installation failed:", error.message);
    res.status(500).json({ error: "Plugin installation failed: " + error.message });
  }
};

export const getInstalledPlugins = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    const pluginsDir = path.join(serverDir, "plugins");
    if (!await fs.pathExists(pluginsDir)) {
      return res.json({ plugins: [] });
    }
    const files = await fs.readdir(pluginsDir);
    const jarFiles = await Promise.all(
      files.filter(f => f.endsWith('.jar')).map(async f => {
        const stats = await fs.stat(path.join(pluginsDir, f));
        return {
          filename: f,
          size: stats.size,
          updatedAt: stats.mtime
        };
      })
    );
    res.json({ plugins: jarFiles });
  } catch(e: any) {
    res.status(500).json({ error: e.message });
  }
};

export const deleteInstalledPlugin = async (req: Request, res: Response) => {
  try {
    const { id, filename } = req.params;
    // Sanitize filename to prevent directory traversal
    const safeFilename = path.basename(filename);
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    const pluginsDir = path.join(serverDir, "plugins");
    const filePath = path.join(pluginsDir, safeFilename);
    if (await fs.pathExists(filePath)) {
      await fs.remove(filePath);
    }
    res.json({ success: true, message: "Plugin removed successfully" });
  } catch(e: any) {
    res.status(500).json({ error: e.message });
  }
};

export const installMod = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { pluginId, pluginName } = req.body; 

  if (!pluginId || !pluginName) {
    return res.status(400).json({ error: "Missing pluginId or pluginName" });
  }

  try {
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    const modsDir = path.join(serverDir, "mods");
    await fs.ensureDir(modsDir);
    
    let downloadUrl = null;
    let filename = `${pluginName.replace(/[^a-zA-Z0-9]/g, '_')}.jar`;
    const axios = (await import("axios")).default;

    const verRes = await axios.get(`https://api.modrinth.com/v2/project/${pluginId}/version`);
    if (verRes.data && verRes.data.length > 0) {
      const file = verRes.data[0].files.find((f: any) => f.primary) || verRes.data[0].files[0];
      if (file) {
          downloadUrl = file.url;
          filename = file.filename || filename;
      }
    }

    if (!downloadUrl) {
      return res.status(404).json({ error: "Could not find a valid download URL for this mod." });
    }

    const filePath = path.join(modsDir, filename);
    const response = await axios({
      url: downloadUrl,
      method: 'GET',
      responseType: 'stream',
      headers: {
         'User-Agent': 'React-Minecraft-Panel/1.0'
      }
    });

    const writer = fs.createWriteStream(filePath);
    response.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    res.json({ success: true, message: "Mod installed successfully" });
  } catch (error: any) {
    console.error("Mod installation failed:", error.message);
    res.status(500).json({ error: "Mod installation failed: " + error.message });
  }
};

export const updateResources = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { ram, cpu, disk, allocationLimit } = req.body;
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    const role = (req as any).user?.role;
    if (role !== "admin" && role !== "owner") return res.status(403).json({ error: "Unauthorized" });

    const nextRam = ram !== undefined ? Number(ram) : Number(server.ram);
    const nextCpu = cpu !== undefined ? Number(cpu) : Number(server.cpu);
    const nextDisk = disk !== undefined ? Number(disk) : Number(server.disk);
    const resourcesChanged =
      nextRam !== Number(server.ram) ||
      nextCpu !== Number(server.cpu) ||
      nextDisk !== Number(server.disk);

    server.ram = nextRam;
    server.cpu = nextCpu;
    server.disk = nextDisk;
    if (allocationLimit !== undefined && allocationLimit !== null && String(allocationLimit).trim() !== "") {
      const parsedLimit = Math.floor(Number(allocationLimit));
      if (!Number.isFinite(parsedLimit) || parsedLimit < 0 || parsedLimit > 1000) {
        return res.status(400).json({ error: "Allocation limit must be a whole number between 0 and 1000." });
      }
      server.allocationLimit = parsedLimit;
    }
    await writeJSON("servers.json", servers);

    // Only stop container if compute resources (RAM/CPU/Disk) actually changed
    if (resourcesChanged && server.containerId) {
      try {
        await stopContainer(server.containerId, server.nodeId);
      } catch (e) {}
    }

    res.json(server);
  } catch (error) {
    res.status(500).json({ error: "Failed to update resources" });
  }
};

export const updateSuspend = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { suspendDuration } = req.body; // permanent, 1_month, 2_months, 24_hours, 1_week, or null
    const servers = await readJSON("servers.json") || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    if ((req as any).user.role !== "admin") return res.status(403).json({ error: "Unauthorized" });

    server.suspended = suspendDuration !== null;
    server.suspendDuration = suspendDuration;
    await writeJSON("servers.json", servers);

    if (server.suspended && server.containerId) {
       try {
         await stopContainer(server.containerId, server.nodeId);
       } catch(e) {}
    }

    res.json(server);
  } catch (error) {
    res.status(500).json({ error: "Failed to suspend server" });
  }
};

// --- Network Allocations ---

const resolveServerHost = async (server: any, req: Request): Promise<string> => {
  const alias = String(server?.ipAlias || "").trim();
  if (alias) {
    return alias.includes(":") ? alias.split(":")[0] : alias;
  }
  if (server?.nodeId && server.nodeId !== "local") {
    const nodes = (await readJSON("nodes.json")) || [];
    const node = nodes.find((n: any) => n.id === server.nodeId);
    if (node?.ip) {
      try {
        return new URL(node.ip.startsWith("http") ? node.ip : `http://${node.ip}`).hostname;
      } catch {
        return String(node.ip).split(":")[0];
      }
    }
  }
  const reqHost = String(req.headers.host || "").split(":")[0].trim();
  return reqHost || "0.0.0.0";
};

const ensureServerAllocations = (server: any): { allocations: any[]; changed: boolean } => {
  let changed = false;
  const primaryPort = Number(server.port) || 25565;
  let allocations: any[] = Array.isArray(server.allocations) ? server.allocations : [];

  if (allocations.length === 0) {
    allocations = [
      {
        id: crypto.randomUUID(),
        ip: "0.0.0.0",
        port: primaryPort,
        note: "",
        primary: true,
      },
    ];
    changed = true;
  } else {
    let hasPrimary = false;
    allocations = allocations.map((a: any) => {
      const normalized = {
        id: a.id || crypto.randomUUID(),
        ip: a.ip || "0.0.0.0",
        port: Number(a.port) || primaryPort,
        note: typeof a.note === "string" ? a.note : "",
        primary: Boolean(a.primary),
      };
      if (normalized.primary && !hasPrimary) {
        hasPrimary = true;
      } else if (normalized.primary && hasPrimary) {
        normalized.primary = false;
        changed = true;
      }
      return normalized;
    });
    if (!hasPrimary) {
      const match = allocations.find((a) => a.port === primaryPort);
      if (match) match.primary = true;
      else allocations[0].primary = true;
      changed = true;
    }
  }

  server.allocations = allocations;
  return { allocations, changed };
};

const canManageServerNetwork = (user: any, server: any): boolean => {
  if (!user || !server) return false;
  if (user.role === "admin" || user.role === "owner") return true;
  return server.owner === user.id || server.owner === user.username;
};

const getServerAllocationLimit = (server: any): number => {
  const n = Number(server?.allocationLimit);
  if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  return 0;
};

const isAdminUser = (user: any): boolean => user?.role === "admin" || user?.role === "owner";

const buildNetworkPayload = async (server: any, req: Request, user: any) => {
  const host = await resolveServerHost(server, req);
  const sorted = [...(server.allocations || [])].sort(
    (a, b) => Number(b.primary) - Number(a.primary) || a.port - b.port
  );
  const allocationLimit = getServerAllocationLimit(server);
  const extraCount = Math.max(0, sorted.length - 1);
  const isAdmin = isAdminUser(user);
  return {
    host,
    primaryPort: Number(server.port) || sorted.find((a) => a.primary)?.port || 25565,
    allocationLimit,
    extraCount,
    canAssign: isAdmin || extraCount < allocationLimit,
    isAdmin,
    allocations: sorted,
  };
};

export const getServerNetwork = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user = (req as any).user;
    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });

    const { changed } = ensureServerAllocations(server);
    if (changed) {
      await writeJSON("servers.json", servers);
    }

    res.json(await buildNetworkPayload(server, req, user));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load network allocations" });
  }
};

export const updateAllocationLimit = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user = (req as any).user;
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: "Only admins can change the allocation limit." });
    }

    const parsed = Math.floor(Number(req.body?.allocationLimit));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
      return res.status(400).json({ error: "Allocation limit must be a whole number between 0 and 1000." });
    }

    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });

    ensureServerAllocations(server);
    server.allocationLimit = parsed;
    await writeJSON("servers.json", servers);

    res.json(await buildNetworkPayload(server, req, user));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update allocation limit" });
  }
};

export const addServerAllocation = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user = (req as any).user;
    const { port: requestedPort, ip, note } = req.body || {};

    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    if (!canManageServerNetwork(user, server)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    ensureServerAllocations(server);

    const allocationLimit = getServerAllocationLimit(server);
    const extraCount = Math.max(0, server.allocations.length - 1);
    if (!isAdminUser(user) && extraCount >= allocationLimit) {
      return res.status(403).json({
        error:
          allocationLimit === 0
            ? "No additional allocations are allowed for this server. Ask an admin to increase the allocation limit."
            : `Allocation limit reached (${extraCount}/${allocationLimit} additional ports in use). Ask an admin to increase the limit.`,
      });
    }

    // Collect every port already used across all servers
    const usedPorts = new Set<number>();
    for (const s of servers) {
      const sp = Number(s.port);
      if (Number.isInteger(sp) && sp > 0) usedPorts.add(sp);
      if (Array.isArray(s.allocations)) {
        for (const a of s.allocations) {
          const ap = Number(a?.port);
          if (Number.isInteger(ap) && ap > 0) usedPorts.add(ap);
        }
      }
    }

    let finalPort: number;
    if (requestedPort !== undefined && requestedPort !== null && String(requestedPort).trim() !== "") {
      finalPort = Number(requestedPort);
      if (!Number.isInteger(finalPort) || finalPort < 1024 || finalPort > 65535) {
        return res.status(400).json({ error: "Port must be a whole number between 1024 and 65535." });
      }
      if (usedPorts.has(finalPort)) {
        return res.status(409).json({ error: `Port ${finalPort} is already assigned.` });
      }
    } else {
      // Auto-select a free port starting from 19000
      let candidate = 19004;
      while (usedPorts.has(candidate) && candidate <= 65535) {
        candidate += 1;
      }
      if (candidate > 65535) {
        return res.status(409).json({ error: "No free ports available." });
      }
      finalPort = candidate;
    }

    const cleanIp = typeof ip === "string" && ip.trim() ? ip.trim() : "0.0.0.0";
    const cleanNote = typeof note === "string" ? note.trim().slice(0, 120) : "";

    const newAllocation = {
      id: crypto.randomUUID(),
      ip: cleanIp,
      port: finalPort,
      note: cleanNote,
      primary: false,
    };

    server.allocations.push(newAllocation);
    await writeJSON("servers.json", servers);

    await logAudit({
      req,
      action: "NETWORK_ALLOCATION_ADD",
      serverId: id,
      serverName: server.name,
      details: `Assigned port ${finalPort} (${cleanIp})`,
      status: "success",
    }).catch(() => {});

    res.json({
      allocation: newAllocation,
      ...(await buildNetworkPayload(server, req, user)),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to assign allocation" });
  }
};

export const updateAllocationNote = async (req: Request, res: Response) => {
  try {
    const { id, allocId } = req.params;
    const user = (req as any).user;
    const { note } = req.body || {};

    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    if (!canManageServerNetwork(user, server)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    ensureServerAllocations(server);
    const alloc = server.allocations.find((a: any) => a.id === allocId);
    if (!alloc) return res.status(404).json({ error: "Allocation not found" });

    alloc.note = typeof note === "string" ? note.trim().slice(0, 120) : "";
    await writeJSON("servers.json", servers);

    res.json(await buildNetworkPayload(server, req, user));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update note" });
  }
};

export const setPrimaryAllocation = async (req: Request, res: Response) => {
  try {
    const { id, allocId } = req.params;
    const user = (req as any).user;

    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    if (!canManageServerNetwork(user, server)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    ensureServerAllocations(server);
    const target = server.allocations.find((a: any) => a.id === allocId);
    if (!target) return res.status(404).json({ error: "Allocation not found" });

    for (const a of server.allocations) {
      a.primary = a.id === allocId;
    }
    server.port = Number(target.port);
    await writeJSON("servers.json", servers);

    // Sync server-port in server.properties if it already exists
    const serverDir = path.join(process.cwd(), ".data", "servers", id);
    const propsPath = path.join(serverDir, "server.properties");
    if (await fs.pathExists(propsPath)) {
      await ensureServerPropertiesKey(serverDir, { "server-port": String(target.port) }).catch(() => {});
    }

    await logAudit({
      req,
      action: "NETWORK_ALLOCATION_PRIMARY",
      serverId: id,
      serverName: server.name,
      details: `Set primary port to ${target.port}`,
      status: "success",
    }).catch(() => {});

    res.json(await buildNetworkPayload(server, req, user));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update primary allocation" });
  }
};

export const deleteServerAllocation = async (req: Request, res: Response) => {
  try {
    const { id, allocId } = req.params;
    const user = (req as any).user;

    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    if (!canManageServerNetwork(user, server)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    ensureServerAllocations(server);
    const target = server.allocations.find((a: any) => a.id === allocId);
    if (!target) return res.status(404).json({ error: "Allocation not found" });
    if (target.primary) {
      return res.status(400).json({ error: "Cannot release the primary allocation. Set another port as primary first." });
    }

    server.allocations = server.allocations.filter((a: any) => a.id !== allocId);
    await writeJSON("servers.json", servers);

    await logAudit({
      req,
      action: "NETWORK_ALLOCATION_DELETE",
      serverId: id,
      serverName: server.name,
      details: `Released port ${target.port}`,
      status: "success",
    }).catch(() => {});

    res.json(await buildNetworkPayload(server, req, user));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to release allocation" });
  }
};

