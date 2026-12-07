import React, { useState, useEffect } from 'react';
import { Menu, Plus, Bell, ShieldCheck, Cpu } from 'lucide-react';
import { useSmartHome } from '../../context/SmartHomeContext';
import { useAuth } from '../../context/AuthContext';

const Navbar = ({ setIsMobileOpen }) => {
  const { setIsAddModalOpen, devices } = useSmartHome();
  const { user } = useAuth();
  const [timeStr, setTimeStr] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
          ' • ' +
          now.toLocaleDateString([], { month: 'short', day: 'numeric' })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, []);

  const onlineNodesCount = devices.filter((d) => d.connectionStatus === 'online').length;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#D5DDEA] px-4 sm:px-6 flex items-center justify-between shadow-sm">
      {/* Left section: Hamburger for mobile + EDITH Home Brand */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setIsMobileOpen(true)}
          aria-label="Open navigation menu"
          className="p-2 min-w-[48px] min-h-[48px] rounded-xl text-[#52607A] hover:text-[#14213D] hover:bg-[#E2E9F5] flex items-center justify-center lg:hidden"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Brand: Visible on mobile only since desktop Sidebar already has the full brand header */}
        <div className="flex flex-col justify-center lg:hidden">
          <h1 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-1.5 leading-none">
            <span className="text-[#1E3A8A]">EDITH</span>
            <span className="text-[#0D9488]">Home</span>
          </h1>
          <p className="text-[8px] sm:text-[9px] font-bold text-[#52607A] tracking-wider uppercase leading-tight mt-1">
            EMBEDDED DEVICE INTELLIGENCE &amp; TECHNOLOGY HUB
          </p>
        </div>

        {/* Desktop Context Label */}
        <div className="hidden lg:flex items-center gap-2 text-xs font-semibold text-[#52607A]">
          <span className="text-[#14213D] font-bold">Smart Home Dashboard</span>
          <span className="text-[#BFC9DA]">•</span>
          <span className="text-[#137C77] font-medium">Realtime Hardware Sync</span>
        </div>
      </div>

      {/* Center: System Time & ESP32 Health Banner */}
      <div className="hidden md:flex items-center gap-3">
        <div className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-full bg-[#E2E9F5]/70 border border-[#D5DDEA] text-xs font-semibold text-[#52607A]">
          <span>{timeStr}</span>
        </div>

        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#E2E9F5] border border-[#D5DDEA] text-xs font-medium">
          <Cpu className="w-4 h-4 text-[#137C77]" />
          <span className="text-[#52607A]">
            ESP32 Nodes: <strong className="text-[#137C77] font-bold">{onlineNodesCount} online</strong>
          </span>
        </div>
      </div>

      {/* Right section: Add Appliance CTA & Profile */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1b2c52] text-white text-sm font-bold shadow-sm transition-all active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Add Appliance</span>
        </button>

        <div className="h-6 w-[1px] bg-[#D5DDEA] hidden sm:block" />

        {/* User avatar & info */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[#243B6B] flex items-center justify-center text-xs font-bold text-white shadow-sm">
            {user?.name ? user.name[0].toUpperCase() : 'P'}
          </div>
          <div className="hidden lg:block text-left">
            <p className="text-xs font-bold text-[#14213D] leading-tight">
              {user?.name || 'Pushparaj Chaudhary'}
            </p>
            <p className="text-[10px] font-medium text-[#52607A]">{user?.homeName || 'Nova Residence'}</p>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
