import React from 'react';
import {
  Cpu,
  Zap,
  Activity,
  Wifi,
  Sparkles,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { useSmartHome } from '../../context/SmartHomeContext';
import { useAuth } from '../../context/AuthContext';

const HomeOverview = () => {
  const { appliances, devices, mqttConnected, localBridgeConnected } = useSmartHome();
  const { user } = useAuth();
  const isLocalActive = localBridgeConnected || devices.some((d) => d.connectionStatus === 'online');

  const totalAppliances = appliances.length;
  const activeAppliances = appliances.filter((a) => {
    if (a.type === 'washing_machine') return a.reportedState.status === 'running';
    return !!a.reportedState?.power;
  }).length;
  const idleAppliances = totalAppliances - activeAppliances;

  // Approximate live power draw
  const totalWatts = appliances.reduce((sum, a) => {
    const isRunning =
      a.reportedState?.power &&
      (a.type !== 'washing_machine' || a.reportedState.status === 'running');
    return sum + (isRunning ? a.energyRating || 50 : 2);
  }, 0);

  const stats = [
    {
      title: 'Active Devices',
      value: `${activeAppliances} / ${totalAppliances}`,
      subtext: `${idleAppliances} appliances in standby`,
      icon: Activity,
      color: 'from-cyan-500 to-blue-600',
      badge: `${Math.round((activeAppliances / (totalAppliances || 1)) * 100)}% load`
    },
    {
      title: 'Current Power Draw',
      value: totalWatts > 1000 ? `${(totalWatts / 1000).toFixed(2)} kW` : `${totalWatts} W`,
      subtext: 'Real-time telemetry draw',
      icon: Zap,
      color: 'from-amber-400 to-orange-500',
      badge: 'Live Metric'
    },
    {
      title: 'ESP32 Nodes',
      value: `${devices.filter((d) => d.connectionStatus === 'online').length} Online`,
      subtext: `${devices.length} hardware hubs connected`,
      icon: Cpu,
      color: 'from-emerald-400 to-teal-500',
      badge: 'Hardware Mesh'
    },
    {
      title: 'Network Link Status',
      value: mqttConnected
        ? 'Synchronized'
        : isLocalActive
        ? 'Hotspot Active'
        : 'Reconnecting',
      subtext: mqttConnected
        ? 'Cloud MQTT Broker Live'
        : isLocalActive
        ? 'Direct ESP32 (192.168.4.1)'
        : 'QoS 1 Pub/Sub Reconnecting',
      icon: Wifi,
      color: mqttConnected
        ? 'from-indigo-500 to-purple-600'
        : isLocalActive
        ? 'from-cyan-500 to-blue-600'
        : 'from-rose-500 to-pink-600',
      badge: mqttConnected ? 'Cloud MQTT' : isLocalActive ? 'Local Hotspot' : 'Offline'
    }
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl p-6 sm:p-8 bg-gradient-to-r from-slate-900 via-[#131b2e] to-slate-900 border border-slate-800 shadow-xl">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/60 border border-cyan-800/60 text-cyan-300 text-xs font-semibold uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              Smart IoT Ecosystem Live
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Welcome back, {user?.name || 'Pushparaj Chaudhary'}
            </h2>
            <p className="text-sm text-slate-400 mt-1 max-w-xl">
              All microcontrollers, relays, PWM controllers, and IR learning receivers are operating
              nominally. Control your home below in real time.
            </p>
          </div>
        </div>
      </div>

      {/* 4 Overview Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.title}
              className="glass-card rounded-2xl p-5 border border-slate-800 relative overflow-hidden group"
            >
              <div className="flex items-center justify-between mb-3">
                <div
                  className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${stat.color} flex items-center justify-center text-white shadow-md group-hover:scale-110 transition-transform`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-300 border border-slate-700">
                  {stat.badge}
                </span>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-400">{stat.title}</p>
                <h3 className="text-2xl font-bold text-white mt-0.5 tracking-tight">{stat.value}</h3>
                <p className="text-[11px] text-slate-400 mt-1">{stat.subtext}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default HomeOverview;
