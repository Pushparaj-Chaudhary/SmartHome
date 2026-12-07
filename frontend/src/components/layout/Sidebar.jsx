import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Cpu,
  Zap,
  Sliders,
  Settings,
  User,
  Radio,
  Sparkles,
  Wifi,
  Mic,
  ChevronRight
} from 'lucide-react';
import { useSmartHome } from '../../context/SmartHomeContext';
import { useAether } from '../../context/AetherVoiceContext';

const Sidebar = ({ isMobileOpen, setIsMobileOpen }) => {
  const { appliances, mqttConnected, localBridgeConnected } = useSmartHome();
  const aether = useAether();

  const navItems = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Appliances', path: '/appliances', icon: Cpu, badge: appliances.length },
    { name: 'Edith Assistant', path: '/assistant', icon: Mic, badge: aether?.armed ? 'Live' : undefined },
    { name: 'Automation', path: '/automation', icon: Sparkles },
    { name: 'Energy Monitoring', path: '/energy', icon: Zap },
    { name: 'Device Settings', path: '/devices', icon: Settings },
    { name: 'Profile', path: '/profile', icon: User }
  ];

  return (
    <>
      {/* Mobile overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#14213D]/60 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 bg-white border-r border-[#D5DDEA] flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 shadow-sm ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-5 py-5 border-b border-[#D5DDEA]">
          <div className="w-10 h-10 rounded-xl bg-[#243B6B] flex items-center justify-center shadow-sm shrink-0">
            <Radio className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-black tracking-tight flex items-center gap-1.5 leading-none">
              <span className="text-[#1E3A8A]">EDITH</span>
              <span className="text-[#0D9488]">Home</span>
            </h1>
            <p className="text-[8.5px] font-bold text-[#52607A] tracking-wider uppercase leading-tight mt-1">
              EMBEDDED DEVICE INTELLIGENCE &amp; TECHNOLOGY HUB
            </p>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setIsMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-semibold transition-all group min-h-[48px] ${
                    isActive
                      ? 'bg-[#243B6B] text-white shadow-sm'
                      : 'text-[#52607A] hover:text-[#14213D] hover:bg-[#E2E9F5]'
                  }`
                }
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-4 h-4 transition-transform group-hover:scale-105" />
                  <span>{item.name}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 text-xs font-bold rounded-full ${
                      item.badge
                        ? 'bg-[#E2E9F5] text-[#243B6B] border border-[#D5DDEA]'
                        : 'bg-transparent'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Real-time Status Card at Bottom */}
        <div className="p-4 border-t border-[#D5DDEA]">
          <div className="p-3.5 rounded-xl bg-[#E2E9F5]/50 border border-[#D5DDEA]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#14213D]">
                {mqttConnected ? 'MQTT Broker' : 'Network Mode'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                  mqttConnected
                    ? 'text-[#137C77]'
                    : localBridgeConnected
                    ? 'text-[#243B6B]'
                    : 'text-amber-600'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    mqttConnected
                      ? 'bg-[#137C77] animate-pulse'
                      : localBridgeConnected
                      ? 'bg-[#243B6B] animate-pulse'
                      : 'bg-amber-600'
                  }`}
                />
                {mqttConnected ? 'Synchronized' : localBridgeConnected ? 'Hotspot Live' : 'Offline'}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#52607A]">
              <span>Hardware Link:</span>
              <span className="text-[#243B6B] font-bold">
                {localBridgeConnected ? 'ESP32 (192.168.4.1)' : 'ESP32 Nodes'}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
