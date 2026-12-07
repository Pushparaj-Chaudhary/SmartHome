import React from 'react';
import AetherVoicePanel from '../components/voice/AetherVoicePanel';

const AetherAssistant = () => (
  <div className="space-y-8 animate-in fade-in duration-200">
    <header>
      <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">Offline voice assistant</span>
      <h1 className="text-[32px] sm:text-[38px] font-bold text-[#14213D] tracking-tight leading-none mt-1">Edith</h1>
      <p className="text-sm text-[#52607A] mt-2 max-w-2xl">
        Talk to your home with this device&apos;s own microphone and speakers. Speech is recognized on your laptop, with no internet, and Edith only says a device changed after the ESP32 confirms it.
      </p>
    </header>
    <AetherVoicePanel />
  </div>
);

export default AetherAssistant;
