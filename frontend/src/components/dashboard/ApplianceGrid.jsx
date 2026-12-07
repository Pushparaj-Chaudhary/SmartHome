import React, { useMemo } from 'react';
import {
  Search,
  SlidersHorizontal,
  Lightbulb,
  Fan,
  Snowflake,
  Refrigerator,
  Waves,
  Tv,
  Plus,
  Inbox
} from 'lucide-react';
import { useSmartHome } from '../../context/SmartHomeContext';
import LightCard from '../appliances/LightCard';
import FanCard from '../appliances/FanCard';
import ACCard from '../appliances/ACCard';
import RefrigeratorCard from '../appliances/RefrigeratorCard';
import WashingMachineCard from '../appliances/WashingMachineCard';
import TVCard from '../appliances/TVCard';

const ApplianceGrid = () => {
  const {
    appliances,
    rooms,
    activeRoom,
    setActiveRoom,
    activeType,
    setActiveType,
    searchQuery,
    setSearchQuery,
    setIsAddModalOpen
  } = useSmartHome();

  const typeCategories = [
    { id: 'all', name: 'All Devices', icon: SlidersHorizontal },
    { id: 'light', name: 'Lights', icon: Lightbulb },
    { id: 'fan', name: 'Fans', icon: Fan },
    { id: 'ac', name: 'Climate / AC', icon: Snowflake },
    { id: 'refrigerator', name: 'Fridges', icon: Refrigerator },
    { id: 'washing_machine', name: 'Washers', icon: Waves },
    { id: 'tv', name: 'TV / Media', icon: Tv }
  ];

  // Filter appliances based on room, type, and search
  const filteredAppliances = useMemo(() => {
    return appliances.filter((app) => {
      // Room filter
      if (activeRoom !== 'All' && app.room !== activeRoom) return false;
      // Type filter
      if (activeType !== 'all' && app.type !== activeType) return false;
      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesName = app.name?.toLowerCase().includes(query);
        const matchesRoom = app.room?.toLowerCase().includes(query);
        const matchesType = app.type?.toLowerCase().includes(query);
        if (!matchesName && !matchesRoom && !matchesType) return false;
      }
      return true;
    });
  }, [appliances, activeRoom, activeType, searchQuery]);

  const renderApplianceCard = (appliance) => {
    switch (appliance.type) {
      case 'light':
        return <LightCard key={appliance.id} appliance={appliance} />;
      case 'fan':
        return <FanCard key={appliance.id} appliance={appliance} />;
      case 'ac':
        return <ACCard key={appliance.id} appliance={appliance} />;
      case 'refrigerator':
        return <RefrigeratorCard key={appliance.id} appliance={appliance} />;
      case 'washing_machine':
        return <WashingMachineCard key={appliance.id} appliance={appliance} />;
      case 'tv':
        return <TVCard key={appliance.id} appliance={appliance} />;
      default:
        return <LightCard key={appliance.id} appliance={appliance} />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Controls & Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search appliances, rooms, or types..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors shadow-inner"
          />
        </div>

        {/* Room Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          {rooms.map((room) => (
            <button
              key={room}
              onClick={() => setActiveRoom(room)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                activeRoom === room
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-glow-cyan/50'
                  : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              {room}
            </button>
          ))}
        </div>
      </div>

      {/* Appliance Type Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {typeCategories.map((cat) => {
          const Icon = cat.icon;
          const isSelected = activeType === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setActiveType(cat.id)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap ${
                isSelected
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-slate-900/40 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* Grid of Appliance Cards */}
      {filteredAppliances.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredAppliances.map((appliance) => renderApplianceCard(appliance))}
        </div>
      ) : (
        /* Empty State */
        <div className="p-12 text-center rounded-3xl bg-slate-900/40 border border-slate-800 space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-800/80 flex items-center justify-center text-slate-500">
            <Inbox className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-200">No appliances found</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
              There are no appliances matching your current filter or search criteria.
            </p>
          </div>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs shadow-glow-cyan transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add Appliance Now</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ApplianceGrid;
