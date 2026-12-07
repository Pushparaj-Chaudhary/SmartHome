import React from 'react';
import {
  Thermometer,
  Droplets,
  ShieldCheck,
  ChevronRight
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSmartHome } from '../../context/SmartHomeContext';

const RoomClimateCard = () => {
  const { roomClimate, climateGuard } = useSmartHome();

  const hasReading = roomClimate && roomClimate.temperature !== undefined && roomClimate.temperature !== null;
  const temp = hasReading ? Number(roomClimate.temperature) : null;
  const humidity = roomClimate && roomClimate.humidity !== undefined ? Number(roomClimate.humidity) : null;
  const lastUpdated = roomClimate?.lastUpdated || roomClimate?.timestamp;
  const isStale = lastUpdated ? (Date.now() - new Date(lastUpdated).getTime() > 120000) : false;
  const minutesAgo = lastUpdated ? Math.max(1, Math.floor((Date.now() - new Date(lastUpdated).getTime()) / 60000)) : 0;

  const isEnabled = !!climateGuard?.isEnabled;
  const highThreshold = climateGuard?.highThreshold || 26.0;
  const lowThreshold = climateGuard?.lowThreshold || 21.0;

  // Temperature color logic
  const isHot = hasReading && temp >= highThreshold;
  const isCold = hasReading && temp <= lowThreshold;

  let thermalBadge = { label: 'Optimal Comfort', color: 'bg-emerald-50 text-emerald-700 border-emerald-300' };
  if (!hasReading) {
    thermalBadge = { label: 'No Reading Yet', color: 'bg-slate-100 text-[#52607A] border-slate-300' };
  } else if (isStale) {
    thermalBadge = { label: `STALE (${minutesAgo}m ago)`, color: 'bg-amber-50 text-amber-700 border-amber-300' };
  } else if (isHot) {
    thermalBadge = { label: 'High Ambient Heat', color: 'bg-rose-50 text-rose-700 border-rose-300' };
  } else if (isCold) {
    thermalBadge = { label: 'Cool Ambient', color: 'bg-cyan-50 text-cyan-700 border-cyan-300' };
  }

  return (
    <div className="bg-white border border-[#D5DDEA] rounded-[22px] p-6 lg:p-7 relative overflow-hidden shadow-sm">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#137C77] to-cyan-500 flex items-center justify-center text-white shadow-md">
              <Thermometer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-[#14213D] tracking-tight">
                  Living Room Climate
                </h3>
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#137C77]/10 text-[#137C77] border border-[#137C77]/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#137C77] animate-ping" />
                  ESP32 • DHT22 Live
                </span>
              </div>
              <p className="text-xs text-[#52607A]">
                Continuous real-time ambient telemetry over MQTT QoS 1
              </p>
            </div>
          </div>

          <Link
            to="/automation"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E2E9F5] hover:bg-[#D5DDEA] text-[#243B6B] text-xs font-bold transition-all self-start sm:self-auto border border-[#D5DDEA]"
          >
            <ShieldCheck className="w-4 h-4 text-[#137C77]" />
            <span>Climate Guard: {isEnabled ? `Active (${highThreshold}°C)` : 'Paused'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Temperature & Humidity Displays */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {/* Temperature Tile */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] relative overflow-hidden group">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#52607A]">Ambient Temp</span>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${thermalBadge.color}`}>
                {thermalBadge.label}
              </span>
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              {hasReading ? (
                <>
                  <span className="text-4xl font-extrabold text-[#14213D] tracking-tight">
                    {temp.toFixed(1)}
                  </span>
                  <span className="text-xl font-bold text-[#137C77]">°C</span>
                </>
              ) : (
                <span className="text-xl font-bold text-[#8A96AB]">
                  No reading yet
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-2 text-[11px] text-[#52607A]">
              <Thermometer className="w-3.5 h-3.5 text-[#137C77]" />
              <span>{hasReading ? 'DHT22 Sensor Pin GPIO 27' : 'Waiting for telemetry broadcast'}</span>
            </div>
          </div>

          {/* Humidity Tile */}
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] relative overflow-hidden group">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#52607A]">Relative Humidity</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-blue-50 text-blue-700 border-blue-200">
                {humidity === null ? 'No Data' : humidity < 40 ? 'Dry Air' : humidity > 60 ? 'Humid' : 'Comfort Zone'}
              </span>
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              {humidity !== null ? (
                <>
                  <span className="text-4xl font-extrabold text-[#14213D] tracking-tight">
                    {humidity.toFixed(1)}
                  </span>
                  <span className="text-xl font-bold text-blue-600">%</span>
                </>
              ) : (
                <span className="text-xl font-bold text-[#8A96AB]">
                  --.- %
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-2 text-[11px] text-[#52607A]">
              <Droplets className="w-3.5 h-3.5 text-blue-600" />
              <span>{humidity !== null ? 'Hygrometer Sensor Pin GPIO 27' : 'Awaiting sensor reading'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RoomClimateCard;
