import React from 'react';
import { BusinessEntity } from '../../types';
import AsyncImage from '../AsyncImage';

interface PrintableDocumentLayoutProps {
    entity?: BusinessEntity;
    title: string;
    subtitle?: string;
    children: React.ReactNode;
}

export const PrintableDocumentLayout: React.FC<PrintableDocumentLayoutProps> = ({ entity, title, subtitle, children }) => {
    return (
        <div 
            className="print-container font-sans text-sm text-gray-800 bg-white"
            style={{ padding: '20mm', minHeight: '297mm', boxSizing: 'border-box' }}
        >
            <style dangerouslySetInnerHTML={{
                __html: `
                @media print {
                    @page { 
                        size: A4 portrait;
                        margin: 0; 
                    }
                    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    body * { 
                        visibility: hidden; 
                    }
                    .print-container, .print-container * { 
                        visibility: visible !important; 
                    }
                    .print-container { 
                        position: absolute !important; 
                        left: 0 !important; 
                        top: 0 !important; 
                        width: 100% !important;
                    }
                }
            ` }} />
            <table className="w-full">
                <thead>
                    <tr>
                        <td>
                            <div className="print-header-space" />
                        </td>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>
                            <div className="print-content">
                                {children}
                            </div>
                        </td>
                    </tr>
                </tbody>
                <tfoot>
                    <tr>
                        <td>
                            <div className="print-footer-space" />
                        </td>
                    </tr>
                </tfoot>
            </table>

            {/* Header fixed to top of every page */}
            <div className="print-header print-border flex justify-between items-start border-b-2 border-black print-border-b pb-4 px-2">
                <div className="flex items-start gap-4">
                    {entity?.logoImageId ? (
                        <div className="h-14 w-auto max-w-[160px] flex-shrink-0 flex items-center">
                            <AsyncImage imageId={entity.logoImageId} alt={entity.name || 'Company Logo'} className="max-h-14 w-auto object-contain" />
                        </div>
                    ) : entity?.logoUrl ? (
                        <img src={entity.logoUrl} alt={entity.name || 'Company Logo'} className="max-h-14 w-auto max-w-[160px] object-contain flex-shrink-0" />
                    ) : null}
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 uppercase tracking-tighter">{entity?.name || 'BROOKSPEED'}</h1>
                        <p className="text-[10px] text-gray-600 leading-tight">
                            {[entity?.addressLine1, entity?.addressLine2, entity?.city, entity?.postcode].filter(Boolean).join(', ')}
                        </p>
                        <p className="text-[10px] text-gray-600 leading-tight mt-0.5">
                            {[
                                entity?.phone ? `Tel: ${entity.phone}` : null,
                                entity?.email ? `Email: ${entity.email}` : null,
                                entity?.vatNumber ? `VAT: ${entity.vatNumber}` : null,
                            ].filter(Boolean).join(' • ')}
                        </p>
                    </div>
                </div>
                <div className="text-right">
                    <h2 className="text-xl font-bold text-indigo-700 uppercase">{title}</h2>
                    {subtitle && <p className="text-xs font-semibold text-gray-500">{subtitle}</p>}
                </div>
            </div>

            {/* Footer fixed to bottom of every page */}
            <div className="print-footer px-2 py-4 flex justify-between items-end text-[9px] text-gray-500 italic">
                <div>
                    {entity?.invoiceFooterText && <p className="max-w-md">{entity.invoiceFooterText}</p>}
                    <p className="mt-1 font-bold">Registered in England & Wales • {entity?.companyNumber || 'N/A'}</p>
                </div>
                <div className="text-right">
                    <p>Printed on {new Date().toLocaleString('en-GB')}</p>
                    <p className="font-bold">Page 1 of 1</p>
                </div>
            </div>
        </div>
    );
};
