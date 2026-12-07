import React from 'react';
import { User, Shield, Key, Home, LogOut, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

const Profile = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-300">
      {/* Header */}
      <header>
        <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
          System Identity · Master Account
        </span>
        <h1 className="text-[28px] sm:text-[34px] font-bold text-[#14213D] tracking-tight leading-none mt-1 flex items-center gap-2.5">
          <User className="w-7 h-7 text-[#137C77]" />
          Home Configuration & Profile
        </h1>
        <p className="text-sm text-[#52607A] mt-1.5 font-medium">
          Manage system identity, access credentials, and network encryption keys.
        </p>
      </header>

      {/* User Card */}
      <div className="bg-white rounded-[24px] p-6 sm:p-8 border border-[#D5DDEA] shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D5DDEA]">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#243B6B] flex items-center justify-center text-2xl font-extrabold text-white shadow-sm">
              {user?.name ? user.name[0].toUpperCase() : 'P'}
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#14213D]">{user?.name || 'Pushparaj Chaudhary'}</h2>
              <p className="text-xs text-[#52607A] font-medium">{user?.email || 'admin@smarthome.io'}</p>
              <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-[#137C77]/10 text-[#137C77] border border-[#137C77]/25 text-[10px] font-bold uppercase tracking-wider">
                {user?.role || 'Administrator'}
              </span>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-xs font-bold transition-all self-start sm:self-center shadow-sm"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Home & System Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-[#E2E9F5]/40 border border-[#D5DDEA]">
            <div className="flex items-center gap-2 text-xs font-bold text-[#52607A] mb-1">
              <Home className="w-4 h-4 text-[#137C77]" />
              <span>Smart Residence</span>
            </div>
            <p className="text-base font-bold text-[#14213D]">{user?.homeName || 'Nova Smart Residence'}</p>
            <p className="text-[11px] text-[#52607A] font-medium mt-1">Primary IoT Zone</p>
          </div>

          <div className="p-4 rounded-2xl bg-[#E2E9F5]/40 border border-[#D5DDEA]">
            <div className="flex items-center gap-2 text-xs font-bold text-[#52607A] mb-1">
              <Shield className="w-4 h-4 text-emerald-600" />
              <span>Access Level</span>
            </div>
            <p className="text-base font-bold text-emerald-700">Full Root Privileges</p>
            <p className="text-[11px] text-[#52607A] font-medium mt-1">Zero-install local JSON persistence active</p>
          </div>
        </div>

        {/* Security / Token Diagnostics */}
        <div className="p-4 rounded-2xl bg-[#E2E9F5]/30 border border-[#D5DDEA] space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#14213D]">
            <Key className="w-4 h-4 text-amber-500" />
            <span>JWT Bearer Token Status</span>
          </div>
          <p className="text-xs text-[#52607A] font-medium">
            Authenticated via HMAC SHA-256 JWT tokens with automatic refresh.
          </p>
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            <span>Valid Session Active</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
