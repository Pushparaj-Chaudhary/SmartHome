import React, { useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';
import ToastContainer from '../common/ToastContainer';
import AddApplianceModal from '../dashboard/AddApplianceModal';
import EditApplianceModal from '../dashboard/EditApplianceModal';
import VirtualRemote from '../ir/VirtualRemote';
import LearningModeModal from '../ir/LearningModeModal';
import { useAuth } from '../../context/AuthContext';
import { useSmartHome } from '../../context/SmartHomeContext';

const DashboardLayout = () => {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const {
    isAddModalOpen,
    setIsAddModalOpen,
    editingAppliance,
    setEditingAppliance,
    activeRemoteAppliance,
    setActiveRemoteAppliance,
    learningModalData,
    setLearningModalData
  } = useSmartHome();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#E9EEF5] text-[#14213D] flex items-center justify-center font-sans">
        <div className="text-sm font-semibold text-[#52607A]">Loading EDITH Home...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-[#E9EEF5] text-[#14213D] flex flex-col font-sans">
      {/* Sidebar */}
      <Sidebar isMobileOpen={isMobileOpen} setIsMobileOpen={setIsMobileOpen} />

      {/* Main Content Area */}
      <div className="lg:pl-64 flex-1 flex flex-col min-w-0">
        <Navbar setIsMobileOpen={setIsMobileOpen} />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Global Modals & Notifications */}
      <ToastContainer />

      <AddApplianceModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />

      <EditApplianceModal
        isOpen={!!editingAppliance}
        appliance={editingAppliance}
        onClose={() => setEditingAppliance(null)}
      />

      {/* Virtual Remote Drawer / Modal for AC & TV */}
      {activeRemoteAppliance && (
        <VirtualRemote
          appliance={activeRemoteAppliance}
          onClose={() => setActiveRemoteAppliance(null)}
        />
      )}

      {/* IR Signal Learning Wizard Modal */}
      {learningModalData && (
        <LearningModeModal
          data={learningModalData}
          onClose={() => setLearningModalData(null)}
        />
      )}
    </div>
  );
};

export default DashboardLayout;
