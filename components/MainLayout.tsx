import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import { 
    Menu, LogOut, Settings, Building2, UserCheck, LayoutDashboard, 
    Calendar, Wrench, Briefcase, FileText, ShoppingCart, Car, Bike, 
    Archive, Truck, MessageSquare, Phone, CalendarDays, GitPullRequest, Search, X, HelpCircle, Building, AlertCircle, AlertTriangle, BarChart3, Sparkles, Smartphone, MoveVertical, Headphones, Award, Layers, Minimize2
} from 'lucide-react';
import * as T from '../types';
import { useAppSpacing } from '../core/hooks/useAppSpacing';
import { isDev } from '../core/config/firebaseConfig';
import { getUserCpdSummary } from '../core/data/trainingModules';
import { isFeatureEnabled } from '../core/config/featureFlags';

const MainLayout: React.FC<{ 
    children: React.ReactNode, 
    onOpenManagement: () => void, 
    onOpenHelpCentre: () => void, 
    onSearchResult: (type: string, id: string) => void,
    onOpenAssistant?: () => void,
    onOpenBookingAssistant?: () => void,
    onToggleMobileMode?: () => void
}> = ({ children, onOpenManagement, onOpenHelpCentre, onSearchResult, onOpenAssistant, onOpenBookingAssistant, onToggleMobileMode }) => {
    const { 
        currentView, setCurrentView, 
        currentUser, selectedEntityId, setSelectedEntityId, 
        allWorkshops, logout, platformFeatures
    } = useApp();
    const { roles, customers, vehicles, parts, trainingRecords, jobs, inquiries, estimates, saleVehicles } = useData();
    const { isAppSpacing } = useAppSpacing();
    const cpdSummary = getUserCpdSummary(currentUser, trainingRecords);

    const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth >= 1024);
    const [menuStyle, setMenuStyle] = useState<'minimal' | 'rich'>(() => {
        try {
            return localStorage.getItem('brooks_menu_style') === 'minimal' ? 'minimal' : 'rich';
        } catch {
            return 'rich';
        }
    });
    const toggleMenuStyle = (next: 'minimal' | 'rich') => {
        setMenuStyle(next);
        try { localStorage.setItem('brooks_menu_style', next); } catch {}
    };
    const isMinimalMenu = menuStyle === 'minimal';
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchFocused, setIsSearchFocused] = useState(false);

    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth < 1024) {
                setIsSidebarOpen(false);
            } else {
                setIsSidebarOpen(true);
            }
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const searchResults = useMemo(() => {
        if (!searchQuery.trim() || searchQuery.length < 2) return [];
        const q = searchQuery.toLowerCase();

        const customerMatches = customers
            .filter(c => c.searchField?.includes(q))
            .map(c => ({ id: c.id, label: `${c.forename} ${c.surname}`, sub: c.companyName, type: 'Customer', icon: UserCheck }));

        const vehicleMatches = vehicles
            .filter(v => v.searchField?.includes(q) || v.registration?.toLowerCase().includes(q))
            .map(v => ({ id: v.id, label: v.registration, sub: `${v.make} ${v.model}`, type: 'Vehicle', icon: Car }));

        const partMatches = parts
            .filter(p => p.searchField?.includes(q))
            .map(p => ({ id: p.id, label: p.partNumber, sub: p.description, type: 'Part', icon: ShoppingCart }));

        return [...customerMatches, ...vehicleMatches, ...partMatches].slice(0, 8);
    }, [searchQuery, customers, vehicles, parts]);

    const navItems = [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Operations' },
        { id: 'dispatch', label: 'Dispatch', icon: Calendar, group: 'Operations' },
        { id: 'workflow', label: 'Workflow', icon: GitPullRequest, group: 'Operations' },
        { id: 'concierge', label: 'Service Stream', icon: Wrench, group: 'Operations' },
        { id: 'jobs', label: 'Jobs', icon: Briefcase, group: 'Operations' },
        { id: 'estimates', label: 'Estimates', icon: FileText, group: 'Commercial & Billing' },
        { id: 'invoices', label: 'Invoices', icon: FileText, group: 'Commercial & Billing' },
        { id: 'purchaseOrders', label: 'Purchase Orders', icon: ShoppingCart, group: 'Commercial & Billing' },
        { id: 'sales', label: 'Car Sales', icon: Car, group: 'Dealership & Fleet' },
        { id: 'motorcycleSales', label: 'Motorcycle Sales', icon: Bike, group: 'Dealership & Fleet' },
        { id: 'storage', label: 'Vehicle Storage', icon: Archive, group: 'Dealership & Fleet' },
        { id: 'rentals', label: 'Rentals', icon: Truck, group: 'Dealership & Fleet' },
        { id: 'communications', label: 'Comms', icon: MessageSquare, group: 'Comms & Team' },
        { id: 'inquiries', label: 'Enquiries', icon: Phone, group: 'Comms & Team' },
        { id: 'absence', label: 'Absence', icon: CalendarDays, group: 'Comms & Team' },
    ];

    const navBadges = useMemo(() => {
        const matchesEntity = (eid?: string | null) => !selectedEntityId || selectedEntityId === 'all' || eid === selectedEntityId;
        const activeJobs = (jobs || []).filter(j => matchesEntity(j.entityId) && j.status !== 'Cancelled' && j.status !== 'Complete').length;
        const openInquiries = (inquiries || []).filter(i => (!selectedEntityId || selectedEntityId === 'all' || !i.entityId || i.entityId === selectedEntityId) && (i.status === 'Inbox' || i.status === 'New Requests' || (i as any).isUrgent)).length;
        const openEstimates = (estimates || []).filter(e => matchesEntity(e.entityId) && (e.status === 'Draft' || e.status === 'Sent')).length;
        const carStock = (saleVehicles || []).filter(s => matchesEntity(s.entityId) && s.assetCategory !== 'motorcycle' && (s.status === 'Available' || s.status === 'For Sale' || s.status === 'Reserved')).length;
        const bikeStock = (saleVehicles || []).filter(s => matchesEntity(s.entityId) && s.assetCategory === 'motorcycle' && (s.status === 'Available' || s.status === 'For Sale' || s.status === 'Reserved')).length;
        return {
            jobs: activeJobs,
            inquiries: openInquiries,
            estimates: openEstimates,
            sales: carStock,
            motorcycleSales: bikeStock,
        } as Record<string, number>;
    }, [jobs, inquiries, estimates, saleVehicles, selectedEntityId]);

    const activeEntityObj = allWorkshops.find(e => e.id === selectedEntityId);
    const isMotorcycleEntity = Boolean(
        activeEntityObj &&
        selectedEntityId !== 'all' &&
        (activeEntityObj.dealershipAssetType === 'motorcycle' ||
            (activeEntityObj.name || '').toLowerCase().includes('motor') ||
            (activeEntityObj.name || '').toLowerCase().includes('bike'))
    );

    useEffect(() => {
        if (!selectedEntityId || selectedEntityId === 'all') return;
        if (isMotorcycleEntity && currentView === 'sales') {
            setCurrentView('motorcycleSales');
        } else if (!isMotorcycleEntity && currentView === 'motorcycleSales') {
            setCurrentView('sales');
        }
    }, [selectedEntityId, isMotorcycleEntity, currentView, setCurrentView]);

    const userRoleDef = roles.find(r => r.name === currentUser.role);
    const isSuperAdminUser = currentUser.role === 'Super Admin' || Boolean(currentUser.isSuperAdmin) || Boolean(userRoleDef?.managedDataPermissions?.isSuperAdmin);
    const allowedViews = currentUser.allowedViews || userRoleDef?.defaultAllowedViews || [];
    const visibleNavItems = navItems.filter(item => {
        if (!(isSuperAdminUser || allowedViews.includes(item.id as T.ViewType))) return false;
        if (!isFeatureEnabled(item.id, platformFeatures)) return false;
        if (selectedEntityId && selectedEntityId !== 'all') {
            if (isMotorcycleEntity && item.id === 'sales') return false;
            if (!isMotorcycleEntity && item.id === 'motorcycleSales') return false;
        }
        return true;
    });

    return (
        <div className={`flex h-screen bg-gray-100 print:bg-white font-sans text-gray-900 overflow-hidden ${isAppSpacing ? 'app-spacing-mode' : ''}`}>
            
            {isSidebarOpen && (
                <div 
                    className="fixed inset-0 bg-black/50 z-40 lg:hidden print:hidden" 
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            <aside className={`
                fixed inset-y-0 left-0 z-50 lg:relative
                ${isSidebarOpen ? (isMinimalMenu ? 'w-56 translate-x-0' : 'w-64 translate-x-0') : 'w-0 -translate-x-full lg:translate-x-0 lg:w-[70px]'} 
                ${isMinimalMenu ? 'bg-slate-950 border-r border-slate-800/80' : 'bg-slate-900'} text-white transition-all duration-300 flex flex-col flex-shrink-0 overflow-hidden
            `}>
                <div className={`p-4 flex items-center border-b border-slate-800 flex-shrink-0 transition-all duration-200 ${
                    isAppSpacing ? 'h-20 pt-5 pb-3' : 'h-16'
                } ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
                    {isSidebarOpen && (
                        <div className="flex flex-col">
                            <span className="font-bold text-xl tracking-tight leading-tight">BROOKSPEED</span>
                            <span className="text-[10px] text-slate-400 font-mono tracking-wider">v{typeof __APP_VERSION_NUM__ !== 'undefined' ? __APP_VERSION_NUM__ : '8.02.001'}</span>
                        </div>
                    )}
                    <button 
                        onClick={() => setIsSidebarOpen(!isSidebarOpen)} 
                        className="p-1 rounded hover:bg-slate-800 hidden lg:block"
                    >
                        <Menu size={20} />
                    </button>
                    <button onClick={() => setIsSidebarOpen(false)} className="lg:hidden p-1 absolute right-4">
                        <X size={24} />
                    </button>
                </div>
                
                <nav className="flex-grow overflow-y-auto py-3 scrollbar-hide">
                    {isMinimalMenu ? (
                        <div className="px-2 space-y-0.5">
                            {visibleNavItems.map(item => {
                                const isActive = currentView === item.id;
                                return (
                                    <button 
                                        key={item.id}
                                        data-view={item.id}
                                        onClick={() => {
                                            setCurrentView(item.id as T.ViewType);
                                            if (window.innerWidth < 1024) setIsSidebarOpen(false);
                                        }} 
                                        className={`w-full flex items-center px-3 py-2.5 rounded-lg transition-all text-sm ${
                                            isActive
                                                ? 'bg-slate-800/90 text-white border-l-2 border-indigo-400 font-semibold'
                                                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                                        }`}
                                        title={!isSidebarOpen ? item.label : undefined}
                                    >
                                        <item.icon size={19} className={`min-w-[19px] ${isActive ? 'text-indigo-400' : ''}`} />
                                        {(isSidebarOpen || window.innerWidth < 1024) && <span className="ml-3 truncate">{item.label}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="px-2.5 space-y-4">
                            {(['Operations', 'Commercial & Billing', 'Dealership & Fleet', 'Comms & Team'] as const).map(groupName => {
                                const groupItems = visibleNavItems.filter(i => i.group === groupName);
                                if (groupItems.length === 0) return null;
                                return (
                                    <div key={groupName} className="space-y-1">
                                        {(isSidebarOpen || window.innerWidth < 1024) && (
                                            <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                                {groupName}
                                            </div>
                                        )}
                                        {groupItems.map(item => {
                                            const isActive = currentView === item.id;
                                            const badgeCount = navBadges[item.id] || 0;
                                            return (
                                                <button 
                                                    key={item.id}
                                                    data-view={item.id}
                                                    onClick={() => {
                                                        setCurrentView(item.id as T.ViewType);
                                                        if (window.innerWidth < 1024) setIsSidebarOpen(false);
                                                    }} 
                                                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all ${
                                                        isActive
                                                            ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/50'
                                                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                                                    }`}
                                                    title={!isSidebarOpen ? item.label : undefined}
                                                >
                                                    <span className="flex items-center min-w-0">
                                                        <item.icon size={20} className="min-w-[20px]" />
                                                        {(isSidebarOpen || window.innerWidth < 1024) && <span className="ml-3 font-medium text-sm truncate">{item.label}</span>}
                                                    </span>
                                                    {(isSidebarOpen || window.innerWidth < 1024) && badgeCount > 0 && (
                                                        <span className={`ml-2 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                                            isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-indigo-300 border border-slate-700'
                                                        }`}>
                                                            {badgeCount}
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </nav>

                <div className="px-2 pb-2 space-y-1.5">
                    <button
                        onClick={() => {
                            if (window.innerWidth < 1024) setIsSidebarOpen(false);
                            onOpenHelpCentre();
                        }}
                        data-action="help-centre"
                        title="Open Help & CPD Training Studio"
                        className="w-full flex items-center justify-center lg:justify-start px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                    >
                        <HelpCircle size={18} className="min-w-[18px] text-indigo-300" />
                        {(isSidebarOpen || window.innerWidth < 1024) && (
                            <span className="ml-3 flex items-center justify-between flex-1 gap-2">
                                <span>Help &amp; CPD</span>
                                {cpdSummary.requiredCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-900/80 text-[10px] font-bold text-indigo-300">
                                        {cpdSummary.completedCurrentCount}/{cpdSummary.requiredCount}
                                    </span>
                                )}
                            </span>
                        )}
                    </button>

                    {onToggleMobileMode && (
                        <button
                            onClick={() => {
                                setIsSidebarOpen(false);
                                onToggleMobileMode();
                            }}
                            className="w-full flex items-center justify-center lg:justify-start px-3 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors shadow-sm"
                            title="Switch to Mobile / Bay Mode"
                        >
                            <Smartphone size={18} className="min-w-[18px]" />
                            {(isSidebarOpen || window.innerWidth < 1024) && <span className="ml-3">Back to Mobile View</span>}
                        </button>
                    )}
                </div>

                <div 
                    className="p-3 border-t border-slate-800 text-[11px] text-slate-400 text-center font-mono select-none flex items-center justify-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                    onClick={() => {
                        fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
                            .then(r => r.json())
                            .then(d => {
                                if (d.version && typeof __APP_VERSION__ !== 'undefined' && d.version !== __APP_VERSION__) {
                                    window.location.reload();
                                }
                            }).catch(() => {});
                    }}
                    title="System Online — Click to check for updates"
                >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
                    <span className="truncate">
                        {`v${typeof __APP_VERSION_NUM__ !== 'undefined' ? __APP_VERSION_NUM__ : '8.02.001'}`}
                    </span>
                </div>
            </aside>

            <div className="flex-grow flex flex-col h-full overflow-hidden w-full">
                {isDev() && (
                    <div className="bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-widest py-1.5 px-4 text-center flex items-center justify-center gap-2 border-b border-amber-500 shadow-xs flex-shrink-0 z-40">
                        <AlertTriangle size={14} />
                        <span>DEV ENVIRONMENT (intelligent-scheduling-dev) — Changes here do not affect Production</span>
                        <AlertTriangle size={14} />
                    </div>
                )}
                <header className={`bg-white/95 backdrop-blur-sm border-b border-gray-200/80 flex items-center justify-between px-2 lg:px-6 flex-shrink-0 z-30 shadow-xs transition-all duration-200 ${
                    isAppSpacing ? 'h-20 pt-4 pb-2' : 'h-16'
                }`}>
                    <div className="flex items-center gap-2 lg:gap-4 flex-1 min-w-0">
                        <button onClick={() => setIsSidebarOpen(true)} className="lg:hidden p-2 -ml-1 text-gray-600 flex-shrink-0">
                            <Menu size={24} />
                        </button>

                        <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0 bg-indigo-50 sm:bg-transparent px-2 py-1 sm:p-0 rounded-md border border-indigo-100 sm:border-none">
                             <Building2 size={16} className="text-indigo-600 sm:w-[18px] sm:h-[18px]" />
                             <select 
                                value={selectedEntityId} 
                                onChange={(e) => setSelectedEntityId(e.target.value)}
                                className="border-none bg-transparent font-bold text-indigo-900 sm:text-gray-800 focus:ring-0 cursor-pointer outline-none hover:text-indigo-700 transition-colors text-[11px] sm:text-base p-0 m-0 w-16 sm:w-auto truncate"
                                style={{ WebkitAppearance: 'none', MozAppearance: 'none' }}
                             >
                                 {allWorkshops.map(e => (
                                     <option key={e.id} value={e.id}>
                                         {e.name}
                                     </option>
                                 ))}
                             </select>
                             <div className="sm:hidden pointer-events-none text-indigo-500">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                             </div>
                        </div>

                        <div className="relative w-full max-w-[140px] sm:max-w-xs lg:max-w-md">
                            <div className="relative">
                                <Search className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                <input 
                                    type="text"
                                    placeholder="Search..."
                                    className="w-full pl-8 sm:pl-10 pr-4 py-1.5 sm:py-2 bg-gray-50 border border-gray-200 rounded-full text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onFocus={() => setIsSearchFocused(true)}
                                    onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
                                />
                            </div>

                            {isSearchFocused && searchResults.length > 0 && (
                                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden z-50 min-w-[240px]">
                                    {searchResults.map((result, idx) => (
                                        <button 
                                            key={`${result.type}-${result.id}-${idx}`}
                                            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-indigo-50 border-b border-gray-50 last:border-none transition-colors text-left"
                                            onClick={() => {
                                                onSearchResult(result.type.toLowerCase(), result.id);
                                                setSearchQuery('');
                                            }}
                                        >
                                            <div className="p-2 bg-gray-100 rounded-lg text-indigo-600 flex-shrink-0">
                                                <result.icon size={16} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-sm font-bold text-gray-900 truncate">{result.label}</div>
                                                <div className="text-xs text-gray-500 truncate">{result.type} • {result.sub}</div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-2 lg:gap-3 ml-2 flex-shrink-0 overflow-x-auto max-w-[62vw] sm:max-w-none">
                        <div className="hidden md:flex items-center bg-slate-100 p-0.5 rounded-full border border-slate-200/80" title="Switch menu style between Minimalist and Feature-Rich">
                            <button
                                type="button"
                                onClick={() => toggleMenuStyle('minimal')}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                                    isMinimalMenu ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                                }`}
                            >
                                <Minimize2 size={12} /> Minimal
                            </button>
                            <button
                                type="button"
                                onClick={() => toggleMenuStyle('rich')}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                                    !isMinimalMenu ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                                }`}
                            >
                                <Layers size={12} /> Rich
                            </button>
                        </div>

                        {onOpenAssistant && (
                            <button 
                                onClick={onOpenAssistant} 
                                title="Open Brookspeed Master Tech AI Assistant"
                                className={`rounded-full transition-colors flex items-center gap-1.5 font-bold text-xs ${
                                    isMinimalMenu
                                        ? 'p-2 text-slate-600 hover:text-purple-700 hover:bg-purple-50'
                                        : 'px-3 py-1.5 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200/70'
                                }`}
                            >
                                <Sparkles size={18} className="text-purple-600" />
                                {!isMinimalMenu && <span className="hidden xl:inline">AI Tech</span>}
                            </button>
                        )}

                        {onOpenBookingAssistant && (
                            <button 
                                onClick={onOpenBookingAssistant} 
                                title="Open Intelligent Booking Assistant (Receptionist and Customer Modes)"
                                className={`rounded-full transition-colors flex items-center gap-1.5 font-bold text-xs ${
                                    isMinimalMenu
                                        ? 'p-2 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50'
                                        : 'px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/70'
                                }`}
                            >
                                <Headphones size={18} className="text-indigo-600" />
                                {!isMinimalMenu && <span className="hidden xl:inline">Booking Assistant</span>}
                            </button>
                        )}

                        <div className="hidden sm:flex items-center gap-3">
                            <div className="flex flex-col items-end">
                                <span className="text-xs font-bold text-gray-900 leading-none">{currentUser.name}</span>
                                <span className="text-[10px] text-gray-500 uppercase">
                                    {currentUser.role} • <span className="font-mono text-indigo-600">v{typeof __APP_VERSION_NUM__ !== 'undefined' ? __APP_VERSION_NUM__ : '8.02.001'}</span>
                                </span>
                            </div>
                        </div>

                        <button 
                            onClick={logout}
                            data-action="logout"
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors"
                        >
                            <LogOut size={18} />
                        </button>

                        {(currentUser.role === 'Admin' || currentUser.role === 'Super Admin' || Boolean(currentUser.isSuperAdmin)) && (
                            <button 
                                onClick={onOpenManagement} 
                                data-action="management"
                                className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-colors"
                            >
                                <Settings size={20} />
                            </button>
                        )}
                    </div>
                </header>

                <main className={`flex-grow overflow-auto relative bg-gray-100 print:bg-white transition-all duration-200 ${
                    isAppSpacing ? 'pt-3 pb-4' : ''
                }`}>
                    {children}
                </main>

            </div>
        </div>
    );
};

export default MainLayout;
