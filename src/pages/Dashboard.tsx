import React, { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Terminal, MapPin, Shield, ArrowRight, Server, Box, Activity } from 'lucide-react';
import { useDashboardData } from '../hooks/useDashboardData';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { servers: rawServers } = useDashboardData();
  const realServers = Array.isArray(rawServers) ? rawServers : [];
  const { panelName } = useSettings();
  
  const pName = panelName || 'Nova Panel';
  const nameParts = pName.split(' ');
  const firstWord = nameParts[0]?.toUpperCase() || 'NOVA';
  const restWords = nameParts.slice(1).join(' ').toUpperCase();

  // Scroll reveal animation
  useEffect(() => {
    const mainEl = document.querySelector('main');
    const observer = new IntersectionObserver(entries => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                e.target.classList.add('active');
                observer.unobserve(e.target);
            }
        });
    }, { root: mainEl || null, threshold: 0.1, rootMargin: '0px 0px -20px 0px' });
    
    document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [realServers]);

  const myServers = useMemo(() => {
    if (!user) return [];
    return realServers.filter(s => {
      if (!s.owner) return false;
      return s.owner === user.id || s.owner === user.username || s.owner === user.email;
    });
  }, [realServers, user]);

  const operatorServers = useMemo(() => {
    if (!user) return [];
    return realServers.filter(s => {
      return s.owner && s.owner !== user.id && s.owner !== user.username && s.owner !== user.email;
    });
  }, [realServers, user]);

  const { addons } = useSettings();
  const analyticsAddon = addons?.analytics;
  const showAnalytics = analyticsAddon?.enabled && (analyticsAddon.visibility === "Public" || user?.role === "admin");

  const discordAddon = addons?.discord;
  const showDiscordDashboard = Boolean(discordAddon?.enabled) && discordAddon?.position === "Dashboard";
  const discordUrl = (discordAddon?.inviteUrl && discordAddon.inviteUrl.trim().length > 0)
    ? discordAddon.inviteUrl.trim()
    : "https://discord.gg";

  const renderServerCard = (s: any, index: number, isAdminView: boolean = false) => {
    const checkStr = `${s.type || ''} ${s.software || ''} ${s.name || ''} ${s.version || ''}`.toLowerCase();
    const isPaper = checkStr.includes('paper');
    const isVelocity = checkStr.includes('velocity');
    const isOnline = s.status === 'online' || s.status === 'ONLINE' || s.status === 'running';
    const typeLabel = s.type || s.software || 'Unknown';
    
    return (
      <article 
        key={s.id} 
        onClick={() => navigate(`/servers/${s.id}`)}
        className={`reveal group relative overflow-hidden flex flex-col md:grid md:grid-cols-12 items-start md:items-center gap-4 rounded-2xl p-5 cursor-pointer transition-all duration-200 border bg-[#0c0c0f]/90 backdrop-blur-md ${
            isOnline
            ? 'hover:bg-[#111115] border-white/[0.12] hover:border-white/[0.24]'
            : 'hover:bg-[#111115] border-white/[0.07] hover:border-white/[0.16]'
        }`}
        style={{transitionDelay: `${(index % 10) * 50}ms`}}
      >
        {isPaper && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-25 z-0">
            <img src="https://papermc.io/_astro/logo-marker-light.vZ8PqE_1.svg" alt="Paper" className="h-20 w-auto object-contain" />
          </div>
        )}
        {isVelocity && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-25 z-0">
            <img src="https://assets.papermc.io/brand/velocity_combination_mark_blue.min.svg" alt="Velocity" className="h-16 w-auto object-contain brightness-0 invert opacity-95" />
          </div>
        )}
        <div className="relative z-10 contents">
        {/* Rank / Index */}
        <div className="hidden md:flex md:col-span-1 justify-center font-mono tabular-nums font-medium text-lg text-zinc-600 group-hover:text-zinc-300 transition-colors">
            {String(index + 1).padStart(2, '0')}
        </div>

        {/* Name & ID */}
        <div className="w-full md:col-span-4 lg:col-span-4">
            <h3 className="font-display font-semibold text-lg md:text-xl tracking-tight text-zinc-100 group-hover:text-white transition-colors truncate flex items-center gap-2">
                {s.name}
            </h3>
            <p className="font-mono text-[11px] text-zinc-400 mt-1 flex items-center gap-2">
                <span className="truncate tabular-nums">{s.id.split('-')[0].toUpperCase()}</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span className="text-zinc-300 truncate max-w-[120px]">{typeLabel}</span>
            </p>
        </div>

        {/* Status / Node */}
        <div className="w-full md:col-span-5 lg:col-span-5 flex flex-wrap sm:flex-nowrap items-start sm:items-center gap-4 sm:gap-6 mt-2 md:mt-0">
            <div className="flex flex-col min-w-[100px]">
                <span className="text-[11px] text-zinc-500 mb-1">Status</span>
                <span className={`flex items-center gap-2 text-xs font-medium capitalize ${isOnline ? 'text-emerald-400' : 'text-zinc-400'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-zinc-600'}`}></span>
                    {s.status || 'offline'}
                </span>
            </div>
            <div className="flex flex-col">
                 <span className="text-[11px] text-zinc-500 mb-1">Node</span>
                 <span className="font-mono text-xs text-zinc-200 flex items-center gap-1.5">
                     <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                     {s.nodeId || 'Local'}
                 </span>
            </div>
            {isAdminView && s.owner && (
                <div className="flex flex-col">
                     <span className="text-[11px] text-zinc-500 mb-1">Owner</span>
                     <span className="font-mono text-xs text-zinc-200 truncate max-w-[120px] flex items-center gap-1.5">
                         <Shield className="w-3.5 h-3.5 text-zinc-500" />
                         {s.owner}
                     </span>
                </div>
            )}
        </div>

        {/* Action */}
        <div className="w-full md:col-span-2 lg:col-span-2 flex items-center justify-end mt-4 md:mt-0">
            <div className="w-9 h-9 rounded-lg bg-white/[0.03] border border-white/[0.08] flex items-center justify-center group-hover:bg-white/[0.08] group-hover:border-white/[0.18] transition-colors">
                <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
            </div>
        </div>
        </div>
      </article>
    );
  };

  return (
    <div className="text-white font-body min-h-full relative selection:bg-theme-600 selection:text-white pb-20">
      <style dangerouslySetInnerHTML={{__html: `
        .bg-grid {
            position:absolute; inset:0; z-index:0; pointer-events:none;
            background-image:
                linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px),
                linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px);
            background-size:56px 56px;
            -webkit-mask-image:radial-gradient(ellipse 95% 75% at 50% 0%, #000 30%, transparent 82%);
                    mask-image:radial-gradient(ellipse 95% 75% at 50% 0%, #000 30%, transparent 82%);
        }
        .noise {
            position:absolute; inset:0; z-index:60; pointer-events:none; opacity:.02;
            background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
        }
        .reveal { opacity:0; transform:translateY(16px); transition:opacity 0.45s cubic-bezier(0.16, 1, 0.3, 1), transform 0.45s cubic-bezier(0.16, 1, 0.3, 1); }
        .reveal.active { opacity:1; transform:translateY(0); }
      `}} />

      <div className="noise" />
      <div className="bg-grid" />

      <div className="relative z-10">

        {/* HEADER */}
        <header className="max-w-7xl mx-auto px-4 md:px-5 pt-8 pb-8">
            <div className="reveal active max-w-4xl">
                <p className="text-sm text-zinc-400 mb-3">
                    Welcome back, <span className="text-zinc-100 font-medium">{user?.username || 'Admin'}</span>
                </p>

                <h1 className="font-display font-semibold leading-[0.98] tracking-tight text-[clamp(2.25rem,4.5vw,3.75rem)] text-white">
                    {firstWord}{restWords ? ` ${restWords}` : ''}
                </h1>
            </div>
        </header>

        {showAnalytics && (
          <div className="max-w-7xl mx-auto px-4 md:px-5 mb-10 reveal active">
            <h2 className="font-mono text-sm tracking-[0.2em] text-theme-500 flex items-center gap-3 mb-6">
                <span className="w-2 h-2 rounded-full bg-theme-500 animate-pulse"></span>
                SYSTEM ANALYTICS
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30">Alpha</span>
                <span className="flex-1 h-px bg-gradient-to-r from-theme-500/50 to-transparent"></span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-zinc-950/40 border border-zinc-800 p-5 rounded-2xl backdrop-blur-md">
                <div className="text-xs font-mono text-zinc-400 mb-2 uppercase tracking-widest">Network Status</div>
                <div className="text-2xl font-bold font-display text-emerald-400 flex items-center gap-2">
                  <Activity size={24} /> Optimal
                </div>
              </div>
              <div className="bg-zinc-950/40 border border-zinc-800 p-5 rounded-2xl backdrop-blur-md">
                <div className="text-xs font-mono text-zinc-400 mb-2 uppercase tracking-widest">Global Memory</div>
                <div className="text-2xl font-bold font-display text-white">42% <span className="text-sm font-medium text-zinc-500">Allocated</span></div>
              </div>
              <div className="bg-zinc-950/40 border border-zinc-800 p-5 rounded-2xl backdrop-blur-md">
                <div className="text-xs font-mono text-zinc-400 mb-2 uppercase tracking-widest">Active Instances</div>
                <div className="text-2xl font-bold font-display text-theme-400">{realServers.filter(s => s.status === 'online').length} / {realServers.length}</div>
              </div>
            </div>
          </div>
        )}

        {showDiscordDashboard && (
          <div className="max-w-7xl mx-auto px-4 md:px-5 mb-8 reveal active">
            <div className="relative overflow-hidden bg-gradient-to-r from-[#5865F2]/20 via-zinc-900/60 to-zinc-950/80 border border-[#5865F2]/30 p-6 rounded-2xl backdrop-blur-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-lg shadow-[#5865F2]/10">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#5865F2] flex items-center justify-center text-white shadow-md shadow-[#5865F2]/40 shrink-0">
                  <svg className="w-7 h-7 fill-current" viewBox="0 0 24 24">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-display font-bold text-lg text-white">Join Our Discord Community</h3>
                  <p className="text-sm text-zinc-400 mt-0.5">Connect with members, receive announcements, and get fast community support.</p>
                </div>
              </div>
              <a 
                href={discordUrl} 
                target="_blank" 
                rel="noreferrer"
                className="px-5 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-semibold text-sm transition-all shadow-md shadow-[#5865F2]/30 flex items-center gap-2 shrink-0 self-stretch md:self-auto justify-center"
              >
                <span>{discordAddon?.buttonStyle === "Labeled" ? "Join Discord" : "Open Discord"}</span>
                <ArrowRight size={16} />
              </a>
            </div>
          </div>
        )}

        {/* 01 MY SERVERS */}
        <section id="servers" className="py-6 border-t border-white/[0.06]">
            <div className="max-w-7xl mx-auto px-4 md:px-5">
                <div className="flex items-center gap-3 mb-6 reveal">
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">01</span>
                    <h2 className="font-display font-semibold tracking-tight text-xl md:text-2xl text-zinc-100 flex items-center gap-2.5">
                        My servers
                    </h2>
                </div>

                <div className="space-y-2.5">
                    {myServers.length > 0 ? (
                        myServers.map((s, i) => renderServerCard(s, i, false))
                    ) : (
                        <div className="py-10 text-center border border-dashed border-white/[0.10] rounded-2xl bg-[#0c0c0f]/70 reveal">
                            <Box className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                            <p className="font-display text-lg text-zinc-200 font-medium">No servers yet</p>
                            <p className="text-sm text-zinc-500 mt-1">Create a server to get started.</p>
                        </div>
                    )}
                </div>
            </div>
        </section>

        {/* 02 OTHER SERVERS (ADMIN ONLY) */}
        {(user?.role === 'admin' || user?.role === 'owner') && (
        <section id="other-servers" className="py-8 border-t border-white/[0.06] mt-4">
            <div className="max-w-7xl mx-auto px-4 md:px-5">
                <div className="flex items-center justify-between mb-6 reveal">
                    <div className="flex items-center gap-3">
                        <span className="font-mono text-xs text-zinc-500 tabular-nums">02</span>
                        <h2 className="font-display font-semibold tracking-tight text-xl md:text-2xl text-zinc-100 flex items-center gap-2.5">
                            Other servers
                        </h2>
                    </div>
                    <span className="hidden md:flex text-xs text-zinc-500">
                        Admin view
                    </span>
                </div>

                <div className="space-y-2.5">
                    {operatorServers.length > 0 ? (
                        operatorServers.map((s, i) => renderServerCard(s, i, true))
                    ) : (
                        <div className="py-8 text-center border border-dashed border-white/[0.10] rounded-2xl bg-[#0c0c0f]/70 reveal">
                            <Shield className="w-9 h-9 text-zinc-600 mx-auto mb-2.5" />
                            <p className="text-sm text-zinc-500">No external servers found</p>
                        </div>
                    )}
                </div>
            </div>
        </section>
        )}
      </div>
    </div>
  );
}
