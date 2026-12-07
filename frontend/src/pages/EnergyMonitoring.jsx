import React, { useState, useEffect } from 'react';
import {
  Zap,
  Sun,
  IndianRupee,
  Activity,
  AlertCircle,
  Cpu,
  Gauge
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import { getEnergyOverview } from '../services/api';
import { getSocket } from '../services/socket';

const EnergyMonitoring = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getEnergyOverview()
      .then((res) => {
        if (res.data?.data) {
          setData(res.data.data);
        }
      })
      .catch((err) => console.error('Energy API error:', err))
      .finally(() => setLoading(false));

    const socket = getSocket();
    const handleSensorReading = (reading) => {
      if (
        reading.sensorType === 'measured_dc_rail' ||
        reading.sensorType === 'measured_dc_appliance' ||
        reading.applianceId?.startsWith('power-') ||
        reading.sensorId?.startsWith('power-') ||
        reading.applianceId === 'fan-001' ||
        reading.applianceId === 'washer-001'
      ) {
        const applianceId =
          reading.applianceId === 'fan-001' || reading.sensorId === 'power-fan'
            ? 'fan-001'
            : (reading.applianceId === 'washer-001' || reading.sensorId === 'power-washer'
              ? 'washer-001'
              : (reading.applianceId?.startsWith('power-') ? reading.applianceId : 'fan-001'));

        const nodeId =
          reading.nodeId ||
          (applianceId === 'fan-001' ? 'esp32-node-01' : 'esp32-node-02');

        setData((prev) => {
          if (!prev) return prev;
          const currentMeasured = prev.measuredAppliances || {};
          const currentRails = prev.rails || {};
          const currentEntry = currentMeasured[applianceId] || {};

          const updatedEntry = {
            ...currentEntry,
            applianceId,
            nodeId,
            sensorId: reading.sensorId || `power-${applianceId}`,
            energySource: 'measured_dc_appliance',
            voltage: reading.voltage,
            current_mA: reading.current_mA,
            power_mW: reading.power_mW,
            powerWatts: +(reading.power_mW / 1000).toFixed(2),
            isStale: false,
            lastUpdated: reading.timestamp || new Date().toISOString(),
            status: 'active'
          };

          return {
            ...prev,
            measuredAppliances: {
              ...currentMeasured,
              [applianceId]: updatedEntry
            },
            rails: {
              ...currentRails,
              [nodeId]: {
                ...updatedEntry,
                energySource: 'measured_dc_rail'
              }
            }
          };
        });
      }
    };

    socket.on('sensor:reading', handleSensorReading);

    const interval = setInterval(() => {
      getEnergyOverview()
        .then((res) => {
          if (res.data?.data) {
            setData(res.data.data);
          }
        })
        .catch(() => {});
    }, 5000);

    return () => {
      clearInterval(interval);
      socket.off('sensor:reading', handleSensorReading);
    };
  }, []);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <header>
        <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
          Telemetry · Power Consumption
        </span>
        <h1 className="text-[28px] sm:text-[34px] font-bold text-[#14213D] tracking-tight leading-none mt-1 flex items-center gap-2.5">
          <Zap className="w-7 h-7 text-amber-500" />
          Energy Monitoring & Analytics
        </h1>
        <p className="text-sm text-[#52607A] mt-1.5 font-medium">
          Real-time wattage telemetry and live appliance load breakdown with measured DC rail sensors per ESP32 node.
        </p>
      </header>

      {/* Energy Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">
              Current Live Draw
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
              <Zap className="w-4 h-4 animate-pulse" />
            </div>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-extrabold text-[#14213D]">
              {data ? data.totalLiveWatts : 0}
            </span>
            <span className="text-xs font-bold text-amber-600">Watts</span>
          </div>
          <p className="text-xs text-[#52607A] font-medium mt-1">Across all running appliances</p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">
              Today's Usage
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#137C77]/10 text-[#137C77] border border-[#137C77]/25 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={data?.todayKwh !== null && data?.todayKwh !== undefined ? "text-3xl font-extrabold text-[#14213D]" : "text-xl font-bold text-slate-400"}>
              {data?.todayKwh !== null && data?.todayKwh !== undefined ? data.todayKwh : 'No data yet'}
            </span>
            {data?.todayKwh !== null && data?.todayKwh !== undefined && (
              <span className="text-xs font-bold text-[#137C77]">kWh</span>
            )}
          </div>
          <p className="text-xs text-[#52607A] font-medium mt-1">Integrated from power transitions</p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">
              Monthly Consumption
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
              <Sun className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={data?.monthKwh !== null && data?.monthKwh !== undefined ? "text-3xl font-extrabold text-[#14213D]" : "text-xl font-bold text-slate-400"}>
              {data?.monthKwh !== null && data?.monthKwh !== undefined ? data.monthKwh : 'No data yet'}
            </span>
            {data?.monthKwh !== null && data?.monthKwh !== undefined && (
              <span className="text-xs font-bold text-indigo-600">kWh</span>
            )}
          </div>
          <p className="text-xs text-[#52607A] font-medium mt-1">Cumulative month-to-date</p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">
              Estimated Bill
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={data?.estimatedBill !== null && data?.estimatedBill !== undefined ? "text-3xl font-extrabold text-[#14213D]" : "text-xl font-bold text-slate-400"}>
              {data?.estimatedBill !== null && data?.estimatedBill !== undefined ? `${(data?.currency || 'INR') === 'INR' ? '₹' : (data?.currency || 'INR') + ' '}${data.estimatedBill}` : 'No data yet'}
            </span>
            {data?.estimatedBill !== null && data?.estimatedBill !== undefined && (
              <span className="text-xs font-bold text-emerald-600">{data?.currency || 'INR'}</span>
            )}
          </div>
          <p className="text-xs text-[#52607A] font-medium mt-1">Based on {(data?.currency || 'INR') === 'INR' ? '₹' : (data?.currency || 'INR') + ' '}{data?.tariff ?? ((data?.currency || 'INR') === 'INR' ? 8.0 : 0.15)}/kWh tier</p>
        </div>
      </div>

      {/* Motor Driver DC Power Telemetry (Measured via INA219) */}
      <div className="bg-white rounded-[22px] p-6 border border-[#D5DDEA] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-[#14213D] flex items-center gap-2">
                <Gauge className="w-5 h-5 text-[#137C77]" />
                Motor Driver DC Power Telemetry (TB6612FNG VM Supply)
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-[#137C77] border border-[#137C77]/30 tracking-wide uppercase">
                measured_dc_appliance
              </span>
            </div>
            <p className="text-xs text-[#52607A] font-medium mt-1">
              Direct physical power measurements from dedicated INA219 current sensors measuring motor driver supplies.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          {/* Fan Motor Card */}
          {(() => {
            const motor = data?.measuredAppliances?.['fan-001'] || data?.rails?.['esp32-node-01'];
            const isStale = !motor || motor.isStale || motor.voltage === null || motor.current_mA === null;

            return (
              <div className="rounded-[18px] border border-[#E2E8F0] p-4 bg-[#F8FAFC]/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full ${isStale ? 'bg-slate-300' : 'bg-emerald-500 animate-pulse'}`} />
                    <div>
                      <span className="text-sm font-bold text-[#14213D] block">
                        Master Ceiling Fan Motor
                      </span>
                      <span className="text-[11px] text-[#52607A] font-medium">
                        Node 1 (Bedroom) · TB6612FNG VM
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#EEF2F6] text-[#52607A]">
                      {motor?.sensorId || 'power-fan'}
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-[#137C77] border border-[#137C77]/20 uppercase">
                      {motor?.energySource || 'measured_dc_appliance'}
                    </span>
                  </div>
                </div>

                {isStale ? (
                  <div className="py-6 flex flex-col items-center justify-center text-center">
                    <AlertCircle className="w-6 h-6 text-slate-300 mb-1" />
                    <span className="text-sm font-bold text-slate-400">No sensor data</span>
                    <span className="text-[11px] text-slate-400 font-medium">Sensor offline or stale</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] text-center">
                        <span className="text-[10px] font-bold text-[#8A96AB] uppercase tracking-wider block">Voltage</span>
                        <span className="text-base font-extrabold text-[#14213D]">{motor.voltage}</span>
                        <span className="text-[10px] font-bold text-[#52607A] ml-0.5">V</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] text-center">
                        <span className="text-[10px] font-bold text-[#8A96AB] uppercase tracking-wider block">Current</span>
                        <span className="text-base font-extrabold text-[#14213D]">{motor.current_mA}</span>
                        <span className="text-[10px] font-bold text-[#52607A] ml-0.5">mA</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] text-center">
                        <span className="text-[10px] font-bold text-[#8A96AB] uppercase tracking-wider block">Power</span>
                        <span className="text-base font-extrabold text-[#14213D]">
                          {motor.powerWatts !== null ? motor.powerWatts : (motor.power_mW / 1000).toFixed(2)}
                        </span>
                        <span className="text-[10px] font-bold text-[#52607A] ml-0.5">W</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium text-[#52607A] pt-1 px-1">
                      <span>Source: <strong className="text-[#137C77] font-semibold">{motor.energySource}</strong></span>
                      {motor.todayKwh !== null && motor.todayKwh !== undefined && (
                        <span>Today: <strong className="text-[#14213D]">{motor.todayKwh} kWh</strong></span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Washer Motor Card */}
          {(() => {
            const motor = data?.measuredAppliances?.['washer-001'] || data?.rails?.['esp32-node-02'];
            const isStale = !motor || motor.isStale || motor.voltage === null || motor.current_mA === null;

            return (
              <div className="rounded-[18px] border border-[#E2E8F0] p-4 bg-[#F8FAFC]/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full ${isStale ? 'bg-slate-300' : 'bg-emerald-500 animate-pulse'}`} />
                    <div>
                      <span className="text-sm font-bold text-[#14213D] block">
                        EcoSilence Washing Machine Motor
                      </span>
                      <span className="text-[11px] text-[#52607A] font-medium">
                        Node 2 (Kitchen) · TB6612FNG VM
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#EEF2F6] text-[#52607A]">
                      {motor?.sensorId || 'power-washer'}
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-[#137C77] border border-[#137C77]/20 uppercase">
                      {motor?.energySource || 'measured_dc_appliance'}
                    </span>
                  </div>
                </div>

                {isStale ? (
                  <div className="py-6 flex flex-col items-center justify-center text-center">
                    <AlertCircle className="w-6 h-6 text-slate-300 mb-1" />
                    <span className="text-sm font-bold text-slate-400">No sensor data</span>
                    <span className="text-[11px] text-slate-400 font-medium">Sensor offline or stale</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] text-center">
                        <span className="text-[10px] font-bold text-[#8A96AB] uppercase tracking-wider block">Voltage</span>
                        <span className="text-base font-extrabold text-[#14213D]">{motor.voltage}</span>
                        <span className="text-[10px] font-bold text-[#52607A] ml-0.5">V</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] text-center">
                        <span className="text-[10px] font-bold text-[#8A96AB] uppercase tracking-wider block">Current</span>
                        <span className="text-base font-extrabold text-[#14213D]">{motor.current_mA}</span>
                        <span className="text-[10px] font-bold text-[#52607A] ml-0.5">mA</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] text-center">
                        <span className="text-[10px] font-bold text-[#8A96AB] uppercase tracking-wider block">Power</span>
                        <span className="text-base font-extrabold text-[#14213D]">
                          {motor.powerWatts !== null ? motor.powerWatts : (motor.power_mW / 1000).toFixed(2)}
                        </span>
                        <span className="text-[10px] font-bold text-[#52607A] ml-0.5">W</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium text-[#52607A] pt-1 px-1">
                      <span>Source: <strong className="text-[#137C77] font-semibold">{motor.energySource}</strong></span>
                      {motor.todayKwh !== null && motor.todayKwh !== undefined && (
                        <span>Today: <strong className="text-[#14213D]">{motor.todayKwh} kWh</strong></span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Per-Appliance Breakdown Bar Chart */}
      <div className="bg-white rounded-[22px] p-6 border border-[#D5DDEA] shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#14213D]">Live Load per Appliance (Watts)</h3>
          <span className="text-xs font-medium text-[#52607A]">Daily consumption values are nominal (rated wattage)</span>
        </div>
        <div className="h-64 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data?.deviceBreakdown || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" stroke="#8A96AB" fontSize={11} tickLine={false} />
              <YAxis stroke="#8A96AB" fontSize={11} unit=" W" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D5DDEA',
                  borderRadius: '14px',
                  boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
                  fontSize: '12px',
                  color: '#14213D'
                }}
              />
              <Bar dataKey="powerWatts" name="Active Draw (Watts)" fill="#243B6B" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default EnergyMonitoring;
