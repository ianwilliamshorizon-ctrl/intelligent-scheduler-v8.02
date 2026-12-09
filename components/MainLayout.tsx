import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../core/state/AppContext';
import { useData } from '../core/state/DataContext';
import { 
    Menu, LogOut, Settings, Building2, UserCheck, LayoutDashboard, 
    Calendar, Wrench, Briefcase, FileText, ShoppingCart, Car, 
    Archive, Truck, MessageSquare, Phone, CalendarDays, GitPullRequest, Search, X, HelpCircle, Building, AlertCircle, BarChart3, Sparkles, Smartphone, MoveVertical, Headphones, Award
} from 'lucide-react';
import * as T from '../types';
import { useAppSpacing } from '../core/hooks/useAppSpacing';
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
    const { roles, customers, vehicles, parts } = useData();
    const { isAppSpacing, toggleAppSpacing, isStandalone } = useAppSpacing();

    const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth >= 1024);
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
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'dispatch', label: 'Dispatch', icon: Calendar },
        { id: 'workflow', label: 'Workflow', icon: GitPullRequest },
        { id: 'concierge', label: 'Service Stream', icon: Wrench },
        { id: 'jobs', label: 'Jobs', icon: Briefcase },
        { id: 'estimates', label: 'Estimates', icon: FileText },
        { id: 'invoices', label: 'Invoices', icon: FileText },
        { id: 'purchaseOrders', label: 'Purchase Orders', icon: ShoppingCart },
        { id: 'financials', label: 'Financial Reporting', icon: BarChart3 },
        { id: 'sales', label: 'Car Sales', icon: Car },
        { id: 'storage', label: 'Vehicle Storage', icon: Archive },
        { id: 'rentals', label: 'Rentals', icon: Truck },
        { id: 'communications', label: 'Comms', icon: MessageSquare },
        { id: 'inquiries', label: 'Inquiries', icon: Phone },
        { id: 'absence', label: 'Absence', icon: CalendarDays },
    ];

    const userRoleDef = roles.find(r => r.name === currentUser.role);
    const allowedViews = currentUser.allowedViews || userRoleDef?.defaultAllowedViews || [];
    const visibleNavItems = navItems.filter(item =>
        allowedViews.includes(item.id as T.ViewType) && isFeatureEnabled(item.id, platformFeatures)
    );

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
                ${isSidebarOpen ? 'w-64 translate-x-0' : 'w-0 -translate-x-full lg:translate-x-0 lg:w-20'} 
                bg-slate-900 text-white transition-all duration-300 flex flex-col flex-shrink-0 overflow-hidden
            `}>
                <div className={`p-4 flex items-center border-b border-slate-800 flex-shrink-0 transition-all duration-200 ${
                    isAppSpacing ? 'h-20 pt-5 pb-3' : 'h-16'
                } ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
                    {isSidebarOpen && (
                        <div className="hidden lg:flex flex-col">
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
                
                <nav className="flex-grow overflow-y-auto py-4 scrollbar-hide">
                    <div className="px-2 space-y-1">
                        {visibleNavItems.map(item => (
                            <button 
                                key={item.id}
                                data-view={item.id}
                                onClick={() => {
                                    setCurrentView(item.id as T.ViewType);
                                    if (window.innerWidth < 1024) setIsSidebarOpen(false);
                                }} 
                                className={`w-full flex items-center p-3 rounded-lg transition-colors ${
                                    currentView === item.id 
                                    ? 'bg-indigo-600 text-white' 
                                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                                }`}
                                title={!isSidebarOpen ? item.label : undefined}
                            >
                                <item.icon size={22} className="min-w-[22px]" />
                                {(isSidebarOpen || window.innerWidth < 1024) && <span className="ml-3 font-medium">{item.label}</span>}
                            </button>
                        ))}
                    </div>
                </nav>

                {onToggleMobileMode && (
                    <div className="px-2 pb-2">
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
                    </div>
                )}

                <div 
                    className="p-3 border-t border-slate-800 text-[11px] text-slate-400 text-center font-mono select-none hidden lg:flex items-center justify-center gap-1.5 hover:text-white transition-colors cursor-pointer"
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
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span>
                        {isSidebarOpen ? `v${typeof __APP_VERSION_NUM__ !== 'undefined' ? __APP_VERSION_NUM__ : '8.02.001'}` : `v${(typeof __APP_VERSION_NUM__ !== 'undefined' ? __APP_VERSION_NUM__ : '8.02.001').split('.')[0] || '8'}`}
                    </span>
                </div>
            </aside>

            <div className="flex-grow flex flex-col h-full overflow-hidden w-full">
                
                <header className={`bg-white border-b border-gray-200 flex items-center justify-between px-2 lg:px-6 flex-shrink-0 z-30 shadow-sm transition-all duration-200 ${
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

                    <div className="flex items-center gap-1 sm:gap-2 lg:gap-4 ml-2 flex-shrink-0 overflow-x-auto max-w-[62vw] sm:max-w-none">
                        {onOpenAssistant && (
                            <button 
                                onClick={onOpenAssistant} 
                                title="Open Brookspeed Master Tech AI Assistant"
                                className="p-2 text-purple-600 hover:text-purple-700 hover:bg-purple-50 rounded-full transition-colors flex items-center gap-1.5 font-bold text-xs"
                            >
                                <Sparkles size={20} className="animate-pulse text-purple-600" />
                                <span className="hidden xl:inline">AI Tech Assistant</span>
                            </button>
                        )}

                        {onOpenBookingAssistant && (
                            <button 
                                onClick={onOpenBookingAssistant} 
                                title="Open Intelligent Booking Assistant (Receptionist and Customer Modes)"
                                className="p-2 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-full transition-colors flex items-center gap-1.5 font-bold text-xs"
                            >
                                <Headphones size={20} className="text-indigo-600" />
                                <span className="hidden xl:inline">Booking Assistant</span>
                            </button>
                        )}

                        {onToggleMobileMode && (
                            <button 
                                onClick={onToggleMobileMode} 
                                title="Switch to Mobile / Bay Mode"
                                className="flex-shrink-0 px-2.5 py-1.5 sm:p-2 text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-full transition-colors flex items-center gap-1.5 font-bold text-xs"
                            >
                                <Smartphone size={16} className="text-indigo-600 sm:w-5 sm:h-5" />
                                <span className="text-[11px] lg:text-xs">Mobile</span>
                            </button>
                        )}

                        <button 
                            onClick={toggleAppSpacing} 
                            title={isAppSpacing ? "App Screen Spacing Active: Extra top padding enabled (Click for Compact mode)" : "Compact Mode: Standard top padding (Click to enable App Screen Spacing)"}
                            className={`p-2 rounded-full transition-colors flex items-center gap-1.5 font-bold text-xs ${
                                isAppSpacing 
                                    ? 'text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 shadow-xs' 
                                    : 'text-gray-400 hover:text-indigo-600 hover:bg-indigo-50'
                            }`}
                        >
                            <MoveVertical size={18} className={isAppSpacing ? "text-indigo-600" : "text-gray-400"} />
                            <span className="hidden xl:inline text-[11px] font-semibold">{isAppSpacing ? 'App Spacing' : 'Compact'}</span>
                        </button>

                         {(() => {
                            const { trainingRecords } = useData();
                            const cpd = getUserCpdSummary(currentUser, trainingRecords);
                            const badgeClasses =
                                cpd.refresherDueCount > 0
                                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                    : cpd.percentComplete === 100
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                        : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100';
                            return (
                                <button
                                    onClick={onOpenHelpCentre}
                                    data-action="help-centre"
                                    title="Open Help & CPD Training Studio"
                                    className={`px-2.5 py-1.5 rounded-full border transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer ${badgeClasses}`}
                                >
                                    <HelpCircle size={16} />
                                    {cpd.requiredCount > 0 && (
                                        <span className="hidden md:inline-flex items-center gap-1 text-[11px]">
                                            <Award size={12} />
                                            CPD {cpd.completedCurrentCount}/{cpd.requiredCount}
                                        </span>
                                    )}
                                </button>
                            );
                        })()}

                        <div className="hidden sm:flex items-center gap-3">
                            <div className="flex flex-col items-end">
                                <span className="text-xs font-bold text-gray-900 leading-none">{currentUser.name}</span>
                                <span className="text-[10px] text-gray-500 uppercase">{currentUser.role}</span>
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
