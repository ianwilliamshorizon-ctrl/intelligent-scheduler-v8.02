
import React, { useState } from 'react';
import { useData } from '../../../core/state/DataContext';
import { NominalCode, NominalCodeRule } from '../../../types';
import { PlusCircle, RefreshCw } from 'lucide-react';
import { getInitialNominalCodes } from '../../../core/data/initialData';
import { saveDocument } from '../../../core/db';
import NominalCodeFormModal from '../../NominalCodeFormModal';
import NominalCodeRuleFormModal from '../../NominalCodeRuleFormModal';
import { useManagementTable } from '../hooks/useManagementTable';

interface ManagementNominalCodesTabProps {
    searchTerm: string;
    onShowStatus: (text: string, type: 'info' | 'success' | 'error') => void;
}

export const ManagementNominalCodesTab: React.FC<ManagementNominalCodesTabProps> = ({ searchTerm, onShowStatus }) => {
    const { nominalCodes, setNominalCodes, nominalCodeRules, setNominalCodeRules, businessEntities } = useData();
    const codesTable = useManagementTable(nominalCodes, 'brooks_nominalCodes', setNominalCodes);
    const rulesTable = useManagementTable(nominalCodeRules, 'brooks_nominalCodeRules', setNominalCodeRules);

    const [selectedCode, setSelectedCode] = useState<NominalCode | null>(null);
    const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);

    const [selectedRule, setSelectedRule] = useState<NominalCodeRule | null>(null);
    const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
    const [isSyncingCodes, setIsSyncingCodes] = useState(false);

    const handleLoadStandardCodes = async () => {
        setIsSyncingCodes(true);
        try {
            const standardCodes = getInitialNominalCodes();
            const existingByCode = new Map(nominalCodes.map(nc => [nc.code.trim().toUpperCase(), nc]));
            const merged = [...nominalCodes];
            const toSave: NominalCode[] = [];

            for (const std of standardCodes) {
                const existing = existingByCode.get(std.code.trim().toUpperCase());
                if (existing) {
                    const updated: NominalCode = {
                        ...existing,
                        name: std.name,
                        description: std.description,
                    };
                    const idx = merged.findIndex(m => m.id === existing.id);
                    if (idx > -1) merged[idx] = updated;
                    toSave.push(updated);
                } else {
                    merged.push(std);
                    toSave.push(std);
                }
            }

            merged.sort((a, b) => a.code.localeCompare(b.code));
            setNominalCodes(merged);
            await Promise.all(toSave.map(nc => saveDocument('brooks_nominalCodes', nc)));
            onShowStatus(`Synced ${standardCodes.length} standard nominal codes to database.`, 'success');
        } catch (err) {
            console.error(err);
            onShowStatus('Failed to sync standard nominal codes.', 'error');
        } finally {
            setIsSyncingCodes(false);
        }
    };

    const filteredCodes = nominalCodes.filter(nc => 
        nc.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
        nc.code.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const filteredRules = nominalCodeRules.filter(rule => {
        const code = nominalCodes.find(c => c.id === rule.nominalCodeId);
        const entity = businessEntities.find(e => e.id === rule.entityId);
        const searchText = searchTerm.toLowerCase();
        return (
            rule.itemType.toLowerCase().includes(searchText) ||
            (entity?.name || '').toLowerCase().includes(searchText) ||
            (rule.keywords || '').toLowerCase().includes(searchText) ||
            (rule.supplierKeywords || '').toLowerCase().includes(searchText) ||
            (code?.name || '').toLowerCase().includes(searchText) ||
            (code?.code || '').toLowerCase().includes(searchText)
        );
    });

    return (
        <div className="space-y-6">
            <div>
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-bold text-gray-700">Financial Nominal Codes ({nominalCodes.length})</h3>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handleLoadStandardCodes}
                            disabled={isSyncingCodes}
                            className="bg-indigo-600 text-white px-3 py-2 rounded hover:bg-indigo-700 shadow flex items-center gap-2 text-sm disabled:opacity-50 cursor-pointer"
                            title="Sync the updated Turnover, Cost of Sales, and Administrative Costs nominal codes into your live database"
                        >
                            <RefreshCw size={15} className={isSyncingCodes ? 'animate-spin' : ''} />
                            {isSyncingCodes ? 'Syncing...' : 'Sync Standard Codes'}
                        </button>
                        <button onClick={() => { setSelectedCode(null); setIsCodeModalOpen(true); }} className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 shadow flex items-center gap-2 text-sm cursor-pointer">
                            <PlusCircle size={16}/> Add Code
                        </button>
                    </div>
                </div>
                <div className="overflow-y-auto max-h-[30vh] border rounded-lg">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-100 sticky top-0"><tr><th className="p-2">Code</th><th className="p-2">Name</th><th className="p-2">Category</th><th className="p-2">Secondary Code</th><th className="p-2">Actions</th></tr></thead>
                        <tbody>
                            {filteredCodes.map(nc => (
                                <tr key={nc.id} className="border-b hover:bg-gray-50">
                                    <td className="p-2 font-mono font-bold">{nc.code}</td>
                                    <td className="p-2">{nc.name}</td>
                                    <td className="p-2 text-xs text-gray-500">{nc.description || '-'}</td>
                                    <td className="p-2 font-mono text-xs">{nc.secondaryCode || '-'}</td>
                                    <td className="p-2">
                                        <button onClick={() => { setSelectedCode(nc); setIsCodeModalOpen(true); }} className="text-indigo-600 hover:underline mr-2">Edit</button>
                                        <button onClick={() => codesTable.deleteItem(nc.id)} className="text-red-600 hover:underline">Delete</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <div>
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-bold text-gray-700">Nominal Assignment Rules</h3>
                    <button onClick={() => { setSelectedRule(null); setIsRuleModalOpen(true); }} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 shadow flex items-center gap-2 text-sm">
                        <PlusCircle size={16}/> Add Rule
                    </button>
                </div>
                <div className="overflow-y-auto max-h-[35vh] border rounded-lg">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-100 sticky top-0">
                            <tr>
                                <th className="p-2 w-16 text-center">Priority</th>
                                <th className="p-2">Type</th>
                                <th className="p-2">Entity</th>
                                <th className="p-2">Keywords (Include)</th>
                                <th className="p-2">Supplier Keywords</th>
                                <th className="p-2">Keywords (Exclude)</th>
                                <th className="p-2">Assigned Code</th>
                                <th className="p-2">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRules.sort((a, b) => b.priority - a.priority).map(rule => {
                                const code = nominalCodes.find(c => c.id === rule.nominalCodeId);
                                const entity = businessEntities.find(e => e.id === rule.entityId);
                                return (
                                    <tr key={rule.id} className="border-b hover:bg-gray-50">
                                        <td className="p-2 text-center font-mono">{rule.priority}</td>
                                        <td className="p-2"><span className="px-2 py-0.5 bg-gray-200 rounded text-xs">{rule.itemType}</span></td>
                                        <td className="p-2 text-xs">{entity ? entity.name : (rule.entityId === 'all' ? 'All Entities' : 'Unknown')}</td>
                                        <td className="p-2 text-xs font-mono">{rule.keywords || '*'}</td>
                                        <td className="p-2 text-xs font-mono text-indigo-700">{rule.supplierKeywords || '-'}</td>
                                        <td className="p-2 text-xs font-mono text-red-600">{rule.excludeKeywords || '-'}</td>
                                        <td className="p-2 text-xs font-semibold">{code ? `${code.code} - ${code.name}` : 'Unknown Code'}</td>
                                        <td className="p-2">
                                            <button onClick={() => { setSelectedRule(rule); setIsRuleModalOpen(true); }} className="text-indigo-600 hover:underline mr-2">Edit</button>
                                            <button onClick={() => rulesTable.deleteItem(rule.id)} className="text-red-600 hover:underline">Delete</button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {isCodeModalOpen && (
                <NominalCodeFormModal 
                    isOpen={isCodeModalOpen} 
                    onClose={() => setIsCodeModalOpen(false)} 
                    onSave={(c) => { codesTable.updateItem(c); setIsCodeModalOpen(false); onShowStatus('Nominal code saved', 'success'); }} 
                    nominalCode={selectedCode} 
                />
            )}

            {isRuleModalOpen && (
                <NominalCodeRuleFormModal 
                    isOpen={isRuleModalOpen} 
                    onClose={() => setIsRuleModalOpen(false)} 
                    onSave={(r) => { rulesTable.updateItem(r); setIsRuleModalOpen(false); onShowStatus('Assignment rule saved', 'success');}} 
                    rule={selectedRule} 
                    nominalCodes={nominalCodes} 
                    businessEntities={businessEntities} 
                />
            )}
        </div>
    );
};
