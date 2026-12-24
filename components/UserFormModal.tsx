import React, { useState, useEffect } from 'react';
import { X, Loader, ShieldCheck, Mail, User, Briefcase, Calendar, UserCheck } from 'lucide-react';
import * as T from '../types';

interface UserFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (user: T.User) => Promise<void>;
    user: T.User | null;
    roles: T.Role[];
    businessEntities: T.BusinessEntity[];
    users: T.User[];
    isCurrentUserSuperAdmin?: boolean;
}

const UserFormModal: React.FC<UserFormModalProps> = ({ isOpen, onClose, onSave, user, roles, businessEntities, users, isCurrentUserSuperAdmin = false }) => {
    const [formData, setFormData] = useState<Partial<T.User>>({});
    const [isSaving, setIsSaving] = useState(false);

    const isEditingSuperAdminUser = Boolean(user?.isSuperAdmin) || user?.role === 'Super Admin' || /ian\s*williams/i.test(user?.name || '');
    const selectableRoles = isCurrentUserSuperAdmin
        ? roles
        : roles.filter(r => r.name !== 'Super Admin' && !r.managedDataPermissions?.isSuperAdmin);

    useEffect(() => {
        if (isOpen) {
            if (user) {
                setFormData({ ...user });
            } else {
                const defaultRole = roles.find(r => r.name !== 'Super Admin' && !r.managedDataPermissions?.isSuperAdmin) || roles[0];
                setFormData({
                    name: '',
                    email: '',
                    role: defaultRole ? (defaultRole.name as any) : undefined,
                    preferredEntityId: businessEntities.length > 0 ? businessEntities[0].id : undefined
                });
            }
        }
    }, [isOpen, user?.id, roles, businessEntities]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);

        const firstName = formData.name?.split(' ')[0] || 'User';
        const safeRole = (!isCurrentUserSuperAdmin && formData.role === 'Super Admin')
            ? (user?.role || 'Admin')
            : formData.role;

        const finalUser = {
            ...formData,
            role: safeRole,
            isSuperAdmin: isCurrentUserSuperAdmin ? (safeRole === 'Super Admin' ? true : formData.isSuperAdmin) : user?.isSuperAdmin,
            isMotTester: Boolean(formData.isMotTester || formData.motTesterId?.trim()),
            motTesterId: formData.motTesterId?.trim() || undefined,
            id: formData.id || `User_${firstName}_${Date.now()}`,
            preferredEntityId: formData.preferredEntityId || (businessEntities.length > 0 ? businessEntities[0].id : '')
        } as T.User;

        try {
            await onSave(finalUser);
        } catch (error) {
            console.error("Save failed:", error);
        } finally {
            setIsSaving(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
                {/* Header */}
                <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-slate-50/50 flex-shrink-0">
                    <div>
                        <h3 className="font-black text-slate-900 uppercase tracking-tighter text-lg">
                            {user ? 'Edit Staff Profile' : 'Authorize New Staff'}
                        </h3>
                        <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                            System Access Management
                        </p>
                    </div>
                    <button 
                        onClick={onClose} 
                        className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-400 transition-colors" 
                        disabled={isSaving}
                    >
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
                    {/* Name Field */}
                    <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Full Name</label>
                        <div className="relative">
                            <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                            <input
                                type="text"
                                required
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-medium"
                                value={formData.name || ''}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                placeholder="e.g. Jack Brook"
                                disabled={isSaving}
                            />
                        </div>
                    </div>

                    {/* MOT Tester Qualification */}
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">MOT Testing Authorisation</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                            <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-indigo-50/40 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={Boolean(formData.isMotTester)}
                                    onChange={(e) => setFormData({ ...formData, isMotTester: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    disabled={isSaving}
                                />
                                <span className="text-sm font-bold text-slate-800">Authorised MOT Tester</span>
                            </label>
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">MOT Tester ID (Optional)</label>
                                <input
                                    type="text"
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono font-bold uppercase"
                                    value={formData.motTesterId || ''}
                                    onChange={(e) => setFormData({
                                        ...formData,
                                        motTesterId: e.target.value.toUpperCase(),
                                        isMotTester: e.target.value.trim() ? true : formData.isMotTester
                                    })}
                                    placeholder="e.g. DVSA Tester ID"
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Email Field */}
                    <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Email Address</label>
                        <div className="relative">
                            <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                            <input
                                type="email"
                                required
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-medium"
                                value={formData.email || ''}
                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                placeholder="jack@brookspeed.com"
                                disabled={isSaving}
                            />
                        </div>
                    </div>

                    {/* MOT Tester Qualification */}
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">MOT Testing Authorisation</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                            <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-indigo-50/40 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={Boolean(formData.isMotTester)}
                                    onChange={(e) => setFormData({ ...formData, isMotTester: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    disabled={isSaving}
                                />
                                <span className="text-sm font-bold text-slate-800">Authorised MOT Tester</span>
                            </label>
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">MOT Tester ID (Optional)</label>
                                <input
                                    type="text"
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono font-bold uppercase"
                                    value={formData.motTesterId || ''}
                                    onChange={(e) => setFormData({
                                        ...formData,
                                        motTesterId: e.target.value.toUpperCase(),
                                        isMotTester: e.target.value.trim() ? true : formData.isMotTester
                                    })}
                                    placeholder="e.g. DVSA Tester ID"
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Backup Email Field */}
                    <div className="space-y-1">
                        <div className="flex justify-between items-center ml-1">
                            <label className="text-[10px] font-black uppercase text-slate-400">Backup Email (Optional)</label>
                        </div>
                        <div className="relative">
                            <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                            <input
                                type="email"
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-medium"
                                value={formData.backupEmail || ''}
                                onChange={(e) => setFormData({ ...formData, backupEmail: e.target.value })}
                                placeholder="e.g. pauline.gmail@gmail.com"
                                disabled={isSaving}
                            />
                        </div>
                        <p className="text-[10px] text-slate-400 ml-1 font-medium leading-normal">
                            For users without a corporate inbox. Password resets will be sent here.
                        </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                         {/* Role Selection */}
                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase text-slate-400 ml-1">System Role</label>
                            <div className="relative">
                                <ShieldCheck size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                                <select
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold appearance-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                    value={formData.role || ''}
                                    onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
                                    required
                                    disabled={isSaving || (!isCurrentUserSuperAdmin && isEditingSuperAdminUser)}
                                    title={!isCurrentUserSuperAdmin && isEditingSuperAdminUser ? 'Only a Super Admin can modify this role' : undefined}
                                >
                                    <option value="" disabled>Select Permissions</option>
                                    {!isCurrentUserSuperAdmin && isEditingSuperAdminUser && user?.role && (
                                        <option value={user.role}>{user.role}</option>
                                    )}
                                    {selectableRoles.map(r => (
                                        <option key={r.id} value={r.name}>{r.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Preferred Entity Selection */}
                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Preferred Entity</label>
                            <div className="relative">
                                <Briefcase size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                                <select
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold appearance-none cursor-pointer"
                                    value={formData.preferredEntityId || ''}
                                    onChange={(e) => setFormData({ ...formData, preferredEntityId: e.target.value })}
                                    required
                                    disabled={isSaving}
                                >
                                    <option value="" disabled>Default Entity</option>
                                    {businessEntities.map(e => (
                                        <option key={e.id} value={e.id}>{e.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* MOT Tester Qualification */}
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">MOT Testing Authorisation</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                            <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-indigo-50/40 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={Boolean(formData.isMotTester)}
                                    onChange={(e) => setFormData({ ...formData, isMotTester: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    disabled={isSaving}
                                />
                                <span className="text-sm font-bold text-slate-800">Authorised MOT Tester</span>
                            </label>
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">MOT Tester ID (Optional)</label>
                                <input
                                    type="text"
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono font-bold uppercase"
                                    value={formData.motTesterId || ''}
                                    onChange={(e) => setFormData({
                                        ...formData,
                                        motTesterId: e.target.value.toUpperCase(),
                                        isMotTester: e.target.value.trim() ? true : formData.isMotTester
                                    })}
                                    placeholder="e.g. DVSA Tester ID"
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </div>
                                         
                    {/* Leave & Absence Settings */}
                    <div className="pt-4 border-t border-slate-100 space-y-4">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">Leave & Absence Settings</h4>
                        
                        <div className="grid grid-cols-2 gap-4">
                            {/* Holiday Entitlement */}
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Entitlement (Days)</label>
                                <div className="relative">
                                    <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                                    <input
                                        type="number"
                                        min="0"
                                        max="365"
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold"
                                        value={formData.holidayEntitlement ?? ''}
                                        onChange={(e) => setFormData({ ...formData, holidayEntitlement: e.target.value ? parseInt(e.target.value, 10) : undefined })}
                                        placeholder="e.g. 25"
                                        disabled={isSaving}
                                    />
                                </div>
                            </div>

                            {/* Holiday Approver */}
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Holiday Approver</label>
                                <div className="relative">
                                    <UserCheck size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                                    <select
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-8 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold appearance-none cursor-pointer"
                                        value={formData.holidayApproverId || ''}
                                        onChange={(e) => setFormData({ ...formData, holidayApproverId: e.target.value || undefined })}
                                        disabled={isSaving}
                                    >
                                        <option value="">No Approver</option>
                                        {users
                                            .filter(u => u.id !== formData.id) // Can't approve own holidays
                                            .map(u => (
                                                <option key={u.id} value={u.id}>{u.name || u.email}</option>
                                            ))
                                        }
                                    </select>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* MOT Tester Qualification */}
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">MOT Testing Authorisation</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                            <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-indigo-50/40 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={Boolean(formData.isMotTester)}
                                    onChange={(e) => setFormData({ ...formData, isMotTester: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    disabled={isSaving}
                                />
                                <span className="text-sm font-bold text-slate-800">Authorised MOT Tester</span>
                            </label>
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">MOT Tester ID (Optional)</label>
                                <input
                                    type="text"
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono font-bold uppercase"
                                    value={formData.motTesterId || ''}
                                    onChange={(e) => setFormData({
                                        ...formData,
                                        motTesterId: e.target.value.toUpperCase(),
                                        isMotTester: e.target.value.trim() ? true : formData.isMotTester
                                    })}
                                    placeholder="e.g. DVSA Tester ID"
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Labor & Payroll Rates */}
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">Labor & Payroll Rates</h4>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black uppercase text-slate-400 ml-1">Individual Hourly Rate (£/hr)</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-sm">£</span>
                                <input
                                    type="number"
                                    step="0.50"
                                    min="0"
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold"
                                    value={formData.hourlyRate ?? ''}
                                    onChange={(e) => setFormData({ ...formData, hourlyRate: e.target.value ? parseFloat(e.target.value) : undefined })}
                                    placeholder="e.g. 35.00"
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </div>

                    {/* MOT Tester Qualification */}
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h4 className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">MOT Testing Authorisation</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                            <label className="flex items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-indigo-50/40 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={Boolean(formData.isMotTester)}
                                    onChange={(e) => setFormData({ ...formData, isMotTester: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    disabled={isSaving}
                                />
                                <span className="text-sm font-bold text-slate-800">Authorised MOT Tester</span>
                            </label>
                            <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-slate-400 ml-1">MOT Tester ID (Optional)</label>
                                <input
                                    type="text"
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono font-bold uppercase"
                                    value={formData.motTesterId || ''}
                                    onChange={(e) => setFormData({
                                        ...formData,
                                        motTesterId: e.target.value.toUpperCase(),
                                        isMotTester: e.target.value.trim() ? true : formData.isMotTester
                                    })}
                                    placeholder="e.g. DVSA Tester ID"
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Info Note */}
                    {!user && (
                        <div className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100">
                            <p className="text-[11px] text-indigo-700 leading-relaxed font-medium">
                                <strong>Note:</strong> Creating this profile authorizes the email address. The staff member must then use the <strong>"First Time Setup"</strong> option on the login screen to create their own password.
                            </p>
                        </div>
                    )}

                    {/* Actions */}
                    <div className="pt-2 flex gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 px-4 py-3 rounded-xl text-slate-500 hover:bg-slate-100 text-xs font-black uppercase tracking-widest transition-colors"
                            disabled={isSaving}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="flex-1 px-4 py-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 text-xs font-black uppercase tracking-widest shadow-lg shadow-indigo-100 flex items-center justify-center transition-all active:scale-[0.98]"
                            disabled={isSaving}
                        >
                            {isSaving ? (
                                <Loader className="animate-spin" size={18} />
                            ) : (
                                user ? 'Update Profile' : 'Authorize Staff'
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default UserFormModal;