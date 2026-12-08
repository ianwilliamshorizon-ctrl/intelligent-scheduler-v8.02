import React, { useState, useMemo, Dispatch, SetStateAction, Suspense, lazy } from 'react';
import * as T from '../types';
import { useData } from '../core/state/DataContext';
import { useApp } from '../core/state/AppContext';
import { formatDate, formatReadableDate } from '../core/utils/dateUtils';
import { generateCustomerId } from '../core/utils/customerUtils';
import { ModalState, ModalSetters } from '../core/hooks/useModalState';
import { useWorkshopActions } from '../core/hooks/useWorkshopActions';
import { sendOutboundEmail } from '../core/services/emailService';
import { createEstimateOverrideRecord } from '../core/utils/estimateVersioning';
import { calculatePackagePrices } from '../core/utils/packageUtils';

// Core Modal Components (Always needed or lightweight)
import ConfirmationModal from './ConfirmationModal';

// Lazy Loaded Modal Components
const EditJobModal = lazy(() => import('./EditJobModal'));
const PurchaseOrderFormModal = lazy(() => import('./PurchaseOrderFormModal'));
const BatchAddPurchasesModal = lazy(() => import('./BatchAddPurchasesModal'));
const PurchaseOrderViewModal = lazy(() => import('./PurchaseOrderViewModal'));
const InvoiceFormModal = lazy(() => import('./InvoiceFormModal'));
const InvoiceModal = lazy(() => import('./InvoiceModal'));
const SalesInvoiceModal = lazy(() => import('./SalesInvoiceModal'));
const RentalBookingModal = lazy(() => import('./RentalBookingModal'));
const RentalAgreementModal = lazy(() => import('./RentalAgreementModal'));
const RentalCheckInCheckOutModal = lazy(() => import('./RentalCheckInCheckOutModal'));
const RentalCheckInReportModal = lazy(() => import('./RentalCheckInReportModal'));
const SORContractModal = lazy(() => import('./SORContractModal'));
const OwnerStatementModal = lazy(() => import('./OwnerStatementModal'));
const InternalSaleStatementModal = lazy(() => import('./InternalSaleStatementModal'));
const VehicleOrderFormModal = lazy(() => import('./VehicleOrderFormModal'));
const SalesSummaryReportModal = lazy(() => import('./SalesSummaryReportModal'));
const ProspectFormModal = lazy(() => import('./ProspectFormModal'));
const PrintableProspectsReport = lazy(() => import('./PrintableProspectsReport'));
const InquiryFormModal = lazy(() => import('./InquiryFormModal'));
const LiveAssistant = lazy(() => import('./LiveAssistant'));
const ReceptionistBookingModal = lazy(() => import('./ReceptionistBookingModal'));
const ScheduleJobFromEstimateModal = lazy(() => import('./ScheduleJobFromEstimateModal'));
const ScheduleConfirmationEmailModal = lazy(() => import('./ScheduleConfirmationEmailModal'));
const NominalCodeExportModal = lazy(() => import('./NominalCodeExportModal'));
const CheckInModal = lazy(() => import('./CheckInModal'));
const CheckOutModal = lazy(() => import('./CheckOutModal'));
const EstimateFormModal = lazy(() => import('./EstimateFormModal'));
const EstimateViewModal = lazy(() => import('./EstimateViewModal'));
const SmartCreateJobModal = lazy(() => import('./SmartCreateJobModal'));
const AddSaleVehicleModal = lazy(() => import('./AddSaleVehicleModal'));
const ManageSaleVehicleModal = lazy(() => import('./ManageSaleVehicleModal'));
const CustomerFormModal = lazy(() => import('./CustomerFormModal'));
const VehicleFormModal = lazy(() => import('./VehicleFormModal'));
const VehicleHistoryReportModal = lazy(() => import('./VehicleHistoryReportModal'));
const PartFormModal = lazy(() => import('./PartFormModal'));
const BatchUpdatePORefModal = lazy(() => import('./BatchUpdatePORefModal'));
const LinkEstimateModal = lazy(() => import('./LinkEstimateModal'));

const ModalSuspense: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <Suspense fallback={
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/20 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-2xl flex flex-col items-center gap-4">
                <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-slate-600 dark:text-slate-300 font-medium text-sm">Opening modal...</p>
            </div>
        </div>
    }>
        {children}
    </Suspense>
);


const getNextSequence = (items: any[], entityShortCode: string, prefix: string, key: string): string => {
    if (!entityShortCode) {
        console.error(`Cannot generate ID with prefix ${prefix} because entityShortCode is missing.`);
        return 'ERROR';
    }
    const fullPrefix = `${entityShortCode.toUpperCase()}${prefix}`;
    const relevantItems = items.filter(item => item[key] && typeof item[key] === 'string' && item[key].startsWith(fullPrefix));
    let maxNumber = 0;
    relevantItems.forEach(item => {
        const numberPart = parseInt(item[key].substring(fullPrefix.length), 10);
        if (!isNaN(numberPart) && numberPart > maxNumber) {
            maxNumber = numberPart;
        }
    });
    const newNumber = maxNumber + 1;
    return String(newNumber).padStart(6, '0');
};

const generatePurchaseOrderId = (allPurchaseOrders: T.PurchaseOrder[], entityShortCode: string): string => {
    const prefix = '944';
    const sequence = getNextSequence(allPurchaseOrders, entityShortCode, prefix, 'id');
    return `${entityShortCode}${prefix}${sequence}`;
};

interface AppModalActions {
    handleSaveItem: (setter: React.Dispatch<React.SetStateAction<any[]>>, item: any, collectionOverride?: string) => Promise<any>;
    setCustomers: React.Dispatch<React.SetStateAction<T.Customer[]>>;
    setVehicles: React.Dispatch<React.SetStateAction<T.Vehicle[]>>;
    handleSavePurchaseOrder: (po: T.PurchaseOrder, updatedParts?: T.Part[], updatedEstimate?: T.Estimate) => Promise<void>;
    handleSaveEstimate: (estimate: T.Estimate) => Promise<void>;
    handleSavePart: (part: T.Part) => Promise<any>;
    handleApproveEstimate: (estimate: T.Estimate, selectedOptionalItemIds: string[], notes?: string, scheduledDate?: string) => Promise<void>;
    updateLinkedInquiryStatus: (estimateId: string, newStatus: T.Inquiry['status'] | 'Sent' | 'Approved' | 'Declined', extraUpdates?: Partial<T.Inquiry>) => Promise<void>;
    handleMarkJobAsAwaitingCollection: (jobId: string) => void;
    handleDeleteJob: (jobId: string) => Promise<void>;
    handleRefreshPurchaseOrder: (poId: string) => Promise<T.PurchaseOrder | void>;
    handleEditPart: (part: T.Part) => void;
}

interface AppModalsProps {
    modals: ModalState;
    setters: ModalSetters;
    actions: AppModalActions;
    commonProps: any;
}

const AppModals: React.FC<AppModalsProps> = ({ modals, setters, actions, commonProps }) => {
    const data = useData();
    const { currentUser, selectedEntityId, confirmation, setConfirmation, users } = useApp();
    const workshopActions = useWorkshopActions();

    // Helper for saving
    const handleSaveItem = actions.handleSaveItem;

    /**
     * Resolves the vehicle ID from an inquiry, ensuring details (make, model, year) are present.
     * - If a linked vehicle exists but lacks make/model, updates it from the inquiry's flat fields.
     * - If no linked vehicle but the inquiry has a registration, finds or creates one.
     */
    const resolveVehicleFromInquiry = (inq: T.Inquiry): string => {
        const inquiryReg = (inq.vehicleRegistration || '').toUpperCase().replace(/\s/g, '');
        const cleanInqMake = (inq.vehicleMake && String(inq.vehicleMake).toLowerCase() !== 'unknown') ? inq.vehicleMake : '';
        const cleanInqModel = (inq.vehicleModel && String(inq.vehicleModel).toLowerCase() !== 'unknown') ? inq.vehicleModel : '';

        // Case 1: Inquiry has a linked vehicle
        if (inq.linkedVehicleId) {
            const existingVehicle = data.vehicles.find(v => v.id === inq.linkedVehicleId);
            if (existingVehicle) {
                const yearNum = inq.vehicleYear ? parseInt(inq.vehicleYear) : existingVehicle.year;
                const newMake = (existingVehicle.make && String(existingVehicle.make).toLowerCase() !== 'unknown')
                    ? String(existingVehicle.make)
                    : (cleanInqMake || String(existingVehicle.make || ''));
                const newModel = (existingVehicle.model && String(existingVehicle.model).toLowerCase() !== 'unknown')
                    ? String(existingVehicle.model)
                    : (cleanInqModel || String(existingVehicle.model || ''));
                const updatedVehicle: T.Vehicle = {
                    ...existingVehicle,
                    make: newMake,
                    model: newModel,
                    year: yearNum,
                    vin: existingVehicle.vin || inq.vehicleVin,
                    nextMotDate: existingVehicle.nextMotDate || inq.vehicleMotExpiry,
                    motExpiryDate: existingVehicle.motExpiryDate || inq.vehicleMotExpiry,
                    manufactureDate: existingVehicle.manufactureDate || inq.vehicleManufactureDate,
                    customerId: existingVehicle.customerId || inq.linkedCustomerId || '',
                };
                if (
                    updatedVehicle.make !== existingVehicle.make ||
                    updatedVehicle.model !== existingVehicle.model ||
                    updatedVehicle.year !== existingVehicle.year ||
                    updatedVehicle.vin !== existingVehicle.vin ||
                    updatedVehicle.nextMotDate !== existingVehicle.nextMotDate ||
                    updatedVehicle.motExpiryDate !== existingVehicle.motExpiryDate ||
                    updatedVehicle.manufactureDate !== existingVehicle.manufactureDate ||
                    updatedVehicle.customerId !== existingVehicle.customerId
                ) {
                    handleSaveItem(data.setVehicles, updatedVehicle, 'brooks_vehicles');
                }
            }
            return inq.linkedVehicleId;
        }

        // Case 2: No linked vehicle, but inquiry has a registration, make, or model — try to match existing
        if (inquiryReg || cleanInqMake || cleanInqModel) {
            const matchedVehicle = inquiryReg ? data.vehicles.find(
                v => v.registration?.toUpperCase().replace(/\s/g, '') === inquiryReg
            ) : null;
            if (matchedVehicle) {
                // Backfill details if missing
                const yearNum = inq.vehicleYear ? parseInt(inq.vehicleYear) : matchedVehicle.year;
                const newMake = (matchedVehicle.make && String(matchedVehicle.make).toLowerCase() !== 'unknown')
                    ? String(matchedVehicle.make)
                    : (cleanInqMake || String(matchedVehicle.make || ''));
                const newModel = (matchedVehicle.model && String(matchedVehicle.model).toLowerCase() !== 'unknown')
                    ? String(matchedVehicle.model)
                    : (cleanInqModel || String(matchedVehicle.model || ''));
                const updatedVehicle: T.Vehicle = {
                    ...matchedVehicle,
                    make: newMake,
                    model: newModel,
                    year: yearNum,
                    vin: matchedVehicle.vin || inq.vehicleVin,
                    nextMotDate: matchedVehicle.nextMotDate || inq.vehicleMotExpiry,
                    motExpiryDate: matchedVehicle.motExpiryDate || inq.vehicleMotExpiry,
                    manufactureDate: matchedVehicle.manufactureDate || inq.vehicleManufactureDate,
                    customerId: matchedVehicle.customerId || inq.linkedCustomerId || '',
                };
                if (
                    updatedVehicle.make !== matchedVehicle.make ||
                    updatedVehicle.model !== matchedVehicle.model ||
                    updatedVehicle.year !== matchedVehicle.year ||
                    updatedVehicle.vin !== matchedVehicle.vin ||
                    updatedVehicle.nextMotDate !== matchedVehicle.nextMotDate ||
                    updatedVehicle.motExpiryDate !== matchedVehicle.motExpiryDate ||
                    updatedVehicle.manufactureDate !== matchedVehicle.manufactureDate ||
                    updatedVehicle.customerId !== matchedVehicle.customerId
                ) {
                    handleSaveItem(data.setVehicles, updatedVehicle, 'brooks_vehicles');
                }
                return matchedVehicle.id;
            }

            // Case 3: No match at all — auto-create a vehicle record
            const newVehicleId = crypto.randomUUID();
            const yearNum = inq.vehicleYear ? parseInt(inq.vehicleYear) : undefined;
            const newVehicle: T.Vehicle = {
                id: newVehicleId,
                registration: inq.vehicleRegistration || 'TBA',
                make: inq.vehicleMake || '',
                model: inq.vehicleModel || '',
                year: yearNum,
                vin: inq.vehicleVin || undefined,
                nextMotDate: inq.vehicleMotExpiry || undefined,
                motExpiryDate: inq.vehicleMotExpiry || undefined,
                manufactureDate: inq.vehicleManufactureDate || undefined,
                customerId: inq.linkedCustomerId || '',
            } as T.Vehicle;
            handleSaveItem(data.setVehicles, newVehicle, 'brooks_vehicles');

            // Also link the vehicle back to the inquiry
            handleSaveItem(data.setInquiries, { ...inq, linkedVehicleId: newVehicleId }, 'brooks_inquiries');

            return newVehicleId;
        }

        return '';
    };

    /**
     * Resolves the customer ID from an inquiry, ensuring details (address, postcode, email, phone) are synced.
     * - If a linked customer exists, updates any missing address/contact fields from the inquiry.
     * - If no linked customer, tries to match existing by email, phone, name, or postcode.
     * - If no match, auto-creates a customer record from inquiry details.
     */
    const resolveCustomerFromInquiry = (inq: T.Inquiry): string => {
        // Case 1: Inquiry has a linked customer
        if (inq.linkedCustomerId) {
            const existingCustomer = data.customers.find(c => c.id === inq.linkedCustomerId);
            if (existingCustomer) {
                const updatedCustomer: T.Customer = {
                    ...existingCustomer,
                    addressLine1: existingCustomer.addressLine1 || inq.addressLine1 || '',
                    addressLine2: existingCustomer.addressLine2 || inq.addressLine2 || '',
                    city: existingCustomer.city || inq.city || '',
                    county: existingCustomer.county || inq.county || '',
                    postcode: existingCustomer.postcode || inq.postcode || '',
                    email: existingCustomer.email || inq.fromEmail || '',
                    phone: existingCustomer.phone || inq.fromPhone || '',
                    mobile: existingCustomer.mobile || inq.fromPhone || '',
                };
                if (
                    updatedCustomer.addressLine1 !== existingCustomer.addressLine1 ||
                    updatedCustomer.addressLine2 !== existingCustomer.addressLine2 ||
                    updatedCustomer.city !== existingCustomer.city ||
                    updatedCustomer.county !== existingCustomer.county ||
                    updatedCustomer.postcode !== existingCustomer.postcode ||
                    updatedCustomer.email !== existingCustomer.email ||
                    updatedCustomer.phone !== existingCustomer.phone ||
                    updatedCustomer.mobile !== existingCustomer.mobile
                ) {
                    handleSaveItem(data.setCustomers, updatedCustomer, 'brooks_customers');
                }
                return existingCustomer.id;
            }
        }

        // Case 2: No linked customer, try to match existing customer by email or phone (never by name alone to avoid hijacking new customers)
        const inquiryEmail = (inq.fromEmail || '').toLowerCase().trim();
        const inquiryPhone = (inq.fromPhone || '').replace(/\s/g, '');

        const matchedCustomer = (inquiryEmail || inquiryPhone) ? data.customers.find(c => {
            if (inquiryEmail && c.email?.toLowerCase().trim() === inquiryEmail) return true;
            if (inquiryPhone && (c.phone?.replace(/\s/g, '') === inquiryPhone || c.mobile?.replace(/\s/g, '') === inquiryPhone)) return true;
            return false;
        }) : null;

        if (matchedCustomer) {
            const updatedCustomer: T.Customer = {
                ...matchedCustomer,
                addressLine1: matchedCustomer.addressLine1 || inq.addressLine1 || '',
                addressLine2: matchedCustomer.addressLine2 || inq.addressLine2 || '',
                city: matchedCustomer.city || inq.city || '',
                county: matchedCustomer.county || inq.county || '',
                postcode: matchedCustomer.postcode || inq.postcode || '',
                email: matchedCustomer.email || inq.fromEmail || '',
                phone: matchedCustomer.phone || inq.fromPhone || '',
                mobile: matchedCustomer.mobile || inq.fromPhone || '',
            };
            if (
                updatedCustomer.addressLine1 !== matchedCustomer.addressLine1 ||
                updatedCustomer.addressLine2 !== matchedCustomer.addressLine2 ||
                updatedCustomer.city !== matchedCustomer.city ||
                updatedCustomer.county !== matchedCustomer.county ||
                updatedCustomer.postcode !== matchedCustomer.postcode ||
                updatedCustomer.email !== matchedCustomer.email ||
                updatedCustomer.phone !== matchedCustomer.phone ||
                updatedCustomer.mobile !== matchedCustomer.mobile
            ) {
                handleSaveItem(data.setCustomers, updatedCustomer, 'brooks_customers');
            }
            // Link customer to inquiry
            handleSaveItem(data.setInquiries, { ...inq, linkedCustomerId: matchedCustomer.id }, 'brooks_inquiries');
            return matchedCustomer.id;
        }

        // Case 3: Auto-create customer record if inquiry has contact/address info
        if (inq.fromName || inq.fromEmail || inq.fromPhone || inq.addressLine1 || inq.postcode) {
            const nameParts = (inq.fromName || '').trim().split(/\s+/);
            const forename = nameParts[0] || 'Unknown';
            const surname = nameParts.slice(1).join(' ') || forename;
            const newCustId = generateCustomerId(surname, data.customers);
            const newCustomer: T.Customer = {
                id: newCustId,
                forename,
                surname,
                email: inq.fromEmail || '',
                phone: inq.fromPhone || '',
                mobile: inq.fromPhone || '',
                addressLine1: inq.addressLine1 || '',
                addressLine2: inq.addressLine2 || '',
                city: inq.city || '',
                county: inq.county || '',
                postcode: inq.postcode || '',
                category: 'Retail',
                isBusinessCustomer: false,
                createdDate: new Date().toISOString(),
            };
            handleSaveItem(data.setCustomers, newCustomer, 'brooks_customers');
            handleSaveItem(data.setInquiries, { ...inq, linkedCustomerId: newCustId }, 'brooks_inquiries');
            return newCustId;
        }

        return '';
    };

    const handleAddCustomerNote = async (customerId: string, noteText: string) => {
        const customer = data.customers.find(c => c.id === customerId);
        if (!customer) return;
        const timestamp = new Date().toLocaleDateString();
        const existingNotes = customer.notes ? `${customer.notes}\n\n` : '';
        const updatedNotes = `${existingNotes}[AI Tech Note ${timestamp}]: ${noteText}`;
        const updatedCustomer = { ...customer, notes: updatedNotes };
        await handleSaveItem(data.setCustomers, updatedCustomer, 'brooks_customers');
        setConfirmation({
            isOpen: true,
            title: 'Note Attached to Customer',
            message: `The AI note has been added to the customer record for ${customer.forename} ${customer.surname}.`,
            type: 'success'
        });
    };

    const handleAddJobNote = async (noteText: string) => {
        const jobId = modals.assistantContextJobId;
        if (!jobId) {
            setConfirmation({
                isOpen: true,
                title: 'No Active Job Context',
                message: 'No specific job was selected for this note. Please use "Save to Customer Record" or open the assistant from a specific job.',
                type: 'info'
            });
            return;
        }
        const job = (data.jobs || []).find(j => j.id === jobId);
        if (!job) return;
        const timestamp = new Date().toLocaleDateString();
        const existingNotes = job.notes ? `${job.notes}\n\n` : '';
        const updatedNotes = `${existingNotes}[AI Note ${timestamp}]: ${noteText}`;
        const updatedJob = { ...job, notes: updatedNotes };
        await handleSaveItem(data.setJobs, updatedJob, 'brooks_jobs');
        setConfirmation({
            isOpen: true,
            title: 'Note Attached to Job',
            message: `The AI note has been added to Job #${job.jobNumber || job.id}.`,
            type: 'success'
        });
    };

    const handleBatchUpdatePoRef = async (updatedPos: T.PurchaseOrder[]) => {
        setters.setBatchUpdatePoRefModalOpen(false);
        
        // Update local state in one go for immediate UI refresh
        data.setPurchaseOrders(prev => {
            const next = [...(prev || [])];
            updatedPos.forEach(upd => {
                const idx = next.findIndex(p => p.id === upd.id);
                if (idx !== -1) next[idx] = upd;
            });
            return next;
        });

        // Persist to database in background
        for (const upd of updatedPos) {
            await actions.handleSaveItem(data.setPurchaseOrders, upd, 'brooks_purchaseOrders');
        }
    };

    return (
        <>
            <ConfirmationModal 
                isOpen={confirmation.isOpen} 
                title={confirmation.title} 
                message={confirmation.message} 
                onClose={() => setConfirmation({ ...confirmation, isOpen: false })} 
                onConfirm={confirmation.onConfirm}
                confirmText={confirmation.confirmText}
                cancelText={confirmation.cancelText}
                type={confirmation.type}
            />

            {modals.batchUpdatePoRefModalOpen && (
                <ModalSuspense>
                    <BatchUpdatePORefModal
                        isOpen={modals.batchUpdatePoRefModalOpen}
                        onClose={() => setters.setBatchUpdatePoRefModalOpen(false)}
                        onSave={handleBatchUpdatePoRef}
                        purchaseOrders={data.purchaseOrders}
                        suppliers={data.suppliers}
                    />
                </ModalSuspense>
            )}

            {modals.isEditJobModalOpen && modals.selectedJobId && (
                <ModalSuspense>
                    <EditJobModal
                        isOpen={true}
                        onClose={() => {
                            setters.setIsEditJobModalOpen(false);
                            setters.setEditJobInitialTab(null);
                        }}
                        selectedJobId={modals.selectedJobId}
                        initialTab={modals.editJobInitialTab || undefined}
                        purchaseOrders={data.purchaseOrders}
                        onRaiseSupplementaryEstimate={(job) => setters.setEstimateFormModal({
                            isOpen: true,
                            estimate: {
                                jobId: job.id,
                                customerId: job.customerId,
                                vehicleId: job.vehicleId,
                                entityId: job.entityId,
                                status: 'Draft'
                            }
                        })}
                        onViewEstimate={(est) => setters.setEstimateViewModal({ isOpen: true, estimate: est })}
                        onViewCustomer={(customerId) => setters.setCustomerModal({ isOpen: true, customerId })}
                        onViewVehicle={(vehicleId) => setters.setVehicleModal({ isOpen: true, vehicleId })}
                        onCheckIn={(job) => setters.setCheckInJob(job)}
                        onCheckOut={(job) => setters.setCheckOutJob(job)}
                        onDelete={actions.handleDeleteJob}
                        generatePurchaseOrderId={generatePurchaseOrderId}
                        onOpenPurchaseOrder={(po) => setters.setPoModal({ isOpen: true, po })}
                        rentalBookings={data.rentalBookings}
                        onOpenRentalBooking={(booking) => setters.setRentalBookingModal({ isOpen: true, booking })}
                        onOpenConditionReport={(booking, mode) => setters.setRentalConditionModal({ isOpen: true, booking, mode })}
                        forceRefresh={data.forceRefresh}
                        onGenerateInvoice={(jobId) => setters.setInvoiceFormModal({ isOpen: true, job: data.jobs.find(j => j.id === jobId) || null })}
                        onRaiseEstimateForFinding={(finding, job) => {
                            setters.setEstimateFormModal({
                                isOpen: true,
                                estimate: {
                                    jobId: job.id,
                                    customerId: job.customerId,
                                    vehicleId: job.vehicleId,
                                    entityId: job.entityId,
                                    status: 'Draft',
                                    description: `Lift Finding: ${finding.category} - ${finding.itemLabel}`,
                                    notes: `Urgent recommendation identified during vehicle lift inspection: ${finding.notes}`,
                                    lineItems: [
                                        {
                                            id: `item_${Date.now()}`,
                                            description: `${finding.category}: ${finding.itemLabel} - ${finding.notes}`,
                                            quantity: finding.suggestedLabourHours || 1,
                                            unitPrice: 85,
                                            isLabor: true,
                                            partNumber: 'LABOUR'
                                        },
                                        ...(finding.suggestedParts ? [{
                                            id: `part_${Date.now()}`,
                                            description: finding.suggestedParts,
                                            quantity: 1,
                                            unitPrice: 0,
                                            isLabor: false,
                                            partNumber: 'PARTS'
                                        }] : [])
                                    ]
                                }
                            });
                        }}
                        onRaiseEstimateFromAllFindings={(findings, job) => {
                            const lineItems: any[] = [];
                            findings.forEach((f, idx) => {
                                lineItems.push({
                                    id: `item_labour_${Date.now()}_${idx}`,
                                    description: `${f.category}: ${f.itemLabel} - ${f.notes || ''}`,
                                    quantity: f.suggestedLabourHours || 1,
                                    unitPrice: 85,
                                    isLabor: true,
                                    partNumber: 'LABOUR'
                                });
                                if (f.suggestedParts) {
                                    lineItems.push({
                                        id: `item_part_${Date.now()}_${idx}`,
                                        description: `${f.category} Parts: ${f.suggestedParts}`,
                                        quantity: 1,
                                        unitPrice: 0,
                                        isLabor: false,
                                        partNumber: 'PARTS'
                                    });
                                }
                            });

                            const summary = findings.map(f => `${f.category} (${f.severity === 'urgent' ? '🔴' : '🟡'})`).join(', ');

                            setters.setEstimateFormModal({
                                isOpen: true,
                                estimate: {
                                    jobId: job.id,
                                    customerId: job.customerId,
                                    vehicleId: job.vehicleId,
                                    entityId: job.entityId,
                                    status: 'Draft',
                                    description: `Lift Inspection Findings: ${summary}`,
                                    notes: `Urgent safety & maintenance items identified during vehicle lift inspection:\n${findings.map(f => `• [${f.severity.toUpperCase()}] ${f.category} - ${f.itemLabel}: ${f.notes || ''}`).join('\n')}`,
                                    lineItems
                                }
                            });
                        }}
                    />
                </ModalSuspense>
            )}

            {modals.isSmartCreateOpen && (
                <ModalSuspense>
                    <SmartCreateJobModal
                        isOpen={true}
                        onClose={() => setters.setIsSmartCreateOpen(false)}
                        creationMode={modals.smartCreateMode}
                        onJobCreate={async (jobData, estimateData) => { 
                            await handleSaveItem(data.setJobs, { ...jobData, createdByUserId: currentUser.id }, 'brooks_jobs'); 
                            const est = estimateData || data.estimates.find(e => e.id === jobData.estimateId);
                            if (est) await workshopActions.syncPurchaseOrdersFromEstimate(est, { forceNew: true });
                            setters.setIsSmartCreateOpen(false); 
                        }}
                        onVehicleAndJobCreate={async (c, v, j, estimateData) => { 
                            await handleSaveItem(actions.setCustomers, c, 'brooks_customers'); 
                            await handleSaveItem(actions.setVehicles, v, 'brooks_vehicles'); 
                            await handleSaveItem(data.setJobs, { ...j, createdByUserId: currentUser.id }, 'brooks_jobs'); 
                            const est = estimateData || data.estimates.find(e => e.id === j.estimateId);
                            if (est) await workshopActions.syncPurchaseOrdersFromEstimate(est, { forceNew: true });
                            setters.setIsSmartCreateOpen(false); 
                        }}
                        onEstimateCreate={async (estData) => { 
                            const targetInquiryId = modals.smartCreateInquiryId || estData.linkedInquiryId;
                            const estWithInquiry = { ...estData, linkedInquiryId: targetInquiryId || estData.linkedInquiryId };
                            await handleSaveItem(data.setEstimates, estWithInquiry, 'brooks_estimates'); 
                            if (estWithInquiry.jobId) await workshopActions.syncPurchaseOrdersFromEstimate(estWithInquiry, { forceNew: true });
                            
                            if (targetInquiryId) {
                                const inq = data.inquiries.find(i => i.id === targetInquiryId);
                                if (inq) await handleSaveItem(data.setInquiries, { ...inq, status: 'Quoted or Responded', linkedEstimateId: estWithInquiry.id }, 'brooks_inquiries');
                                setters.setSmartCreateInquiryId(null);
                            }
                            setters.setIsSmartCreateOpen(false); 
                        }}
                        onVehicleAndEstimateCreate={async (c, v, e) => { 
                            await handleSaveItem(actions.setCustomers, c, 'brooks_customers'); 
                            await handleSaveItem(actions.setVehicles, v, 'brooks_vehicles'); 
                            const targetInquiryId = modals.smartCreateInquiryId || e.linkedInquiryId;
                            const estWithInquiry = { ...e, linkedInquiryId: targetInquiryId || e.linkedInquiryId };
                            await handleSaveItem(data.setEstimates, estWithInquiry, 'brooks_estimates'); 
                            if (estWithInquiry.jobId) await workshopActions.syncPurchaseOrdersFromEstimate(estWithInquiry, { forceNew: true });

                            if (targetInquiryId) {
                                const inq = data.inquiries.find(i => i.id === targetInquiryId);
                                if (inq) await handleSaveItem(data.setInquiries, { 
                                    ...inq, 
                                    status: 'Quoted or Responded', 
                                    linkedEstimateId: estWithInquiry.id,
                                    linkedCustomerId: c.id,
                                    linkedVehicleId: v.id
                                }, 'brooks_inquiries');
                                setters.setSmartCreateInquiryId(null);
                            }
                            setters.setIsSmartCreateOpen(false); 
                        }}
                        onCustomerAndEstimateCreate={async (c, e) => { 
                            await handleSaveItem(actions.setCustomers, c, 'brooks_customers'); 
                            const targetInquiryId = modals.smartCreateInquiryId || e.linkedInquiryId;
                            const estWithInquiry = { ...e, linkedInquiryId: targetInquiryId || e.linkedInquiryId };
                            await handleSaveItem(data.setEstimates, estWithInquiry, 'brooks_estimates'); 
                            if (estWithInquiry.jobId) await workshopActions.syncPurchaseOrdersFromEstimate(estWithInquiry, { forceNew: true });

                            if (targetInquiryId) {
                                const inq = data.inquiries.find(i => i.id === targetInquiryId);
                                if (inq) await handleSaveItem(data.setInquiries, { 
                                    ...inq, 
                                    status: 'Quoted or Responded', 
                                    linkedEstimateId: estWithInquiry.id,
                                    linkedCustomerId: c.id
                                }, 'brooks_inquiries');
                                setters.setSmartCreateInquiryId(null);
                            }
                            setters.setIsSmartCreateOpen(false); 
                        }}
                        vehicles={data.vehicles}
                        customers={data.customers}
                        servicePackages={data.servicePackages}
                        defaultDate={formatDate(modals.smartCreateDefaultDate)}
                        initialPrompt={modals.smartCreateInitialPrompt}
                        inquiryId={modals.smartCreateInquiryId}
                    />
                </ModalSuspense>
            )}

            {modals.poModal.isOpen && (
                <ModalSuspense>
                    <PurchaseOrderFormModal
                        isOpen={true}
                        onClose={() => setters.setPoModal({isOpen: false, po: null})}
                        onSave={(po, updatedParts, updatedEstimate) => actions.handleSavePurchaseOrder({ ...po, createdByUserId: po.createdByUserId || currentUser.id }, updatedParts, updatedEstimate)}
                        onSavePart={(part) => handleSaveItem(data.setParts, part, 'brooks_parts')}
                        purchaseOrder={modals.poModal.po}
                        suppliers={data.suppliers}
                        taxRates={data.taxRates}
                        businessEntities={data.businessEntities}
                        allPurchaseOrders={data.purchaseOrders}
                        selectedEntityId={selectedEntityId}
                        parts={data.parts}
                        estimates={data.estimates}
                        setParts={data.setParts}
                        jobs={data.jobs}
                        vehicles={data.vehicles}
                        customers={data.customers}
                        setJobs={data.setJobs}
                        servicePackages={data.servicePackages}
                        onViewPurchaseOrder={(po) => { setters.setPoModal({isOpen: false, po: null}); setters.setViewPoModal({isOpen: true, po: po }); }}
                        generatePurchaseOrderId={generatePurchaseOrderId}
                        forceRefresh={data.forceRefresh}
                    />
                </ModalSuspense>
            )}

            {modals.batchPoModalOpen && (
                <ModalSuspense>
                    <BatchAddPurchasesModal 
                        isOpen={modals.batchPoModalOpen}
                        onClose={() => setters.setBatchPoModalOpen(false)}
                        onSave={(poData) => { 
                            const entity = data.businessEntities.find(e => e.id === poData.entityId);
                            const entityShortCode = entity?.shortCode || 'UNK';
                            const newId = generatePurchaseOrderId(data.purchaseOrders, entityShortCode);
                            const newPo: T.PurchaseOrder = { id: newId, ...poData, createdByUserId: currentUser.id } as T.PurchaseOrder;
                            actions.handleSavePurchaseOrder(newPo);
                        }}
                        jobs={data.jobs}
                        vehicles={data.vehicles}
                        suppliers={data.suppliers}
                        taxRates={data.taxRates}
                        selectedEntityId={selectedEntityId}
                        businessEntities={data.businessEntities}
                        parts={data.parts}
                    />
                </ModalSuspense>
            )}

            {modals.viewPoModal.isOpen && modals.viewPoModal.po && (
                <ModalSuspense>
                    <PurchaseOrderViewModal
                        isOpen={modals.viewPoModal.isOpen}
                        onClose={() => setters.setViewPoModal({isOpen: false, po: null})}
                        purchaseOrder={modals.viewPoModal.po}
                        handleSaveItem={handleSaveItem}
                        onUpdate={(updatedPO) => actions.handleSavePurchaseOrder(updatedPO)}
                        onSend={(poId) => {/* your send logic */}}
                        onEditPart={actions.handleEditPart} 
                    />
                </ModalSuspense>
            )}

            {modals.invoiceFormModal.isOpen && (
                <ModalSuspense>
                    <InvoiceFormModal
                        key={modals.invoiceFormModal.invoice?.id || modals.invoiceFormModal.job?.id || 'new'}
                        isOpen={modals.invoiceFormModal.isOpen}
                        onClose={() => setters.setInvoiceFormModal({ isOpen: false, invoice: null, job: null })}
                        onSave={(inv) => {
                            const finalInvoice = { ...inv, createdByUserId: inv.createdByUserId || currentUser.id };
                            handleSaveItem(data.setInvoices, finalInvoice, 'brooks_invoices');
                            if (finalInvoice.jobId) {
                                const job = data.jobs.find(j => j.id === finalInvoice.jobId);
                                if (job) {
                                    const updatedJob = { 
                                        ...job, 
                                        invoiceId: finalInvoice.id, 
                                        status: 'Invoiced' as const,
                                        vehicleStatus: 'Awaiting Collection' as const
                                    };
                                    handleSaveItem(data.setJobs, updatedJob, 'brooks_jobs');
                                }
                            }
                            setters.setInvoiceFormModal({ isOpen: false, invoice: null, job: null });
                            setters.setViewInvoiceModal({ isOpen: true, invoice: finalInvoice });
                        }}
                        invoice={modals.invoiceFormModal.invoice}
                        job={modals.invoiceFormModal.job || null}
                        customers={data.customers}
                        onSaveCustomer={(c) => handleSaveItem(actions.setCustomers, c, 'brooks_customers')}
                        vehicles={data.vehicles}
                        onSaveVehicle={(v) => handleSaveItem(actions.setVehicles, v, 'brooks_vehicles')}
                        businessEntities={data.businessEntities}
                        taxRates={data.taxRates}
                        servicePackages={data.servicePackages}
                        parts={data.parts}
                        invoices={data.invoices}
                        discountCodes={data.discountCodes}
                        selectedEntityId={selectedEntityId}
                    />
                </ModalSuspense>
            )}

            {modals.viewInvoiceModal.isOpen && modals.viewInvoiceModal.invoice && (() => {
                const inv = modals.viewInvoiceModal.invoice;
                const linkedJob = inv.jobId ? data.jobs.find(j => j.id === inv.jobId) : null;
                const linkedVeh = inv.vehicleId 
                    ? data.vehicles.find(v => v.id === inv.vehicleId) 
                    : (linkedJob?.vehicleId ? data.vehicles.find(v => v.id === linkedJob.vehicleId) : null);
                const resolvedCustomerId = inv.customerId || linkedJob?.customerId || linkedVeh?.customerId;
                const customer = resolvedCustomerId ? data.customers.find(c => c.id === resolvedCustomerId) || null : null;

                return (
                    <ModalSuspense>
                        <InvoiceModal
                            isOpen={modals.viewInvoiceModal.isOpen}
                            onClose={() => setters.setViewInvoiceModal({isOpen: false, invoice: null})}
                            invoice={modals.viewInvoiceModal.invoice}
                            customer={customer}
                            vehicle={linkedVeh || null}
                            entity={data.businessEntities.find(e => e.id === modals.viewInvoiceModal.invoice!.entityId)}
                            job={linkedJob || null}
                            taxRates={data.taxRates}
                            servicePackages={data.servicePackages}
                            inspectionTemplates={data.inspectionTemplates}
                            inspectionDiagrams={data.inspectionDiagrams}
                            customers={data.customers}
                            vehicles={data.vehicles}
                            onUpdateInvoice={(updatedInv) => handleSaveItem(data.setInvoices, updatedInv, 'brooks_invoices')}
                            onAssignCustomer={async (invoiceId, customerId) => {
                                const currentInv = modals.viewInvoiceModal.invoice;
                                if (!currentInv) return;
                                const updatedInvoice = { ...currentInv, customerId };
                                await handleSaveItem(data.setInvoices, updatedInvoice, 'brooks_invoices');
                                setters.setViewInvoiceModal({ isOpen: true, invoice: updatedInvoice });
                                if (linkedVeh && !linkedVeh.customerId) {
                                    await handleSaveItem(actions.setVehicles, { ...linkedVeh, customerId }, 'brooks_vehicles');
                                }
                            }}
                            onSaveCustomer={(c) => handleSaveItem(actions.setCustomers, c, 'brooks_customers')}
                            onAssignVehicle={async (invoiceId, vehicleId) => {
                                const currentInv = modals.viewInvoiceModal.invoice;
                                if (!currentInv) return;
                                const updatedInvoice = { ...currentInv, vehicleId };
                                await handleSaveItem(data.setInvoices, updatedInvoice, 'brooks_invoices');
                                setters.setViewInvoiceModal({ isOpen: true, invoice: updatedInvoice });
                                const targetVeh = data.vehicles.find(v => v.id === vehicleId);
                                if (targetVeh && (!targetVeh.customerId || targetVeh.customerId === 'unknown_owner') && currentInv.customerId) {
                                    await handleSaveItem(actions.setVehicles, { ...targetVeh, customerId: currentInv.customerId }, 'brooks_vehicles');
                                }
                            }}
                            onSaveVehicle={(v) => handleSaveItem(actions.setVehicles, v, 'brooks_vehicles')}
                            onInvoiceAction={(id) => actions.handleMarkJobAsAwaitingCollection(id)}
                            onEdit={(invToEdit) => setters.setInvoiceFormModal({ isOpen: true, invoice: invToEdit, job: data.jobs.find(j => j.id === invToEdit.jobId) || null })}
                        />
                    </ModalSuspense>
                );
            })()}

            {modals.salesInvoiceModal.isOpen && modals.salesInvoiceModal.invoice && (() => {
                const inv = modals.salesInvoiceModal.invoice;
                const saleVehicle = data.saleVehicles.find(sv => sv.id === inv.saleVehicleId || (inv.id && sv.invoiceId === inv.id));
                const vehicle = data.vehicles.find(v => v.id === inv.vehicleId || (saleVehicle?.vehicleId && v.id === saleVehicle.vehicleId));
                const buyer = data.customers.find(c => c.id === inv.customerId || (saleVehicle?.buyerCustomerId && c.id === saleVehicle.buyerCustomerId));
                return (
                    <ModalSuspense>
                        <SalesInvoiceModal 
                            isOpen={modals.salesInvoiceModal.isOpen}
                            onClose={() => setters.setSalesInvoiceModal({isOpen: false, invoice: null})}
                            saleVehicle={saleVehicle}
                            invoice={inv}
                            vehicle={vehicle}
                            buyer={buyer}
                            entity={data.businessEntities.find(e => e.id === inv.entityId)}
                            taxRates={data.taxRates}
                            onUpdateInvoice={(updatedInv) => handleSaveItem(data.setInvoices, updatedInv, 'brooks_invoices')}
                        />
                    </ModalSuspense>
                );
            })()}

            {modals.rentalBookingModal.isOpen && (
                <ModalSuspense>
                    <RentalBookingModal 
                        isOpen={modals.rentalBookingModal.isOpen}
                        onClose={() => setters.setRentalBookingModal({isOpen: false, booking: null})}
                        onSave={(b) => handleSaveItem(data.setRentalBookings, b, 'brooks_rentalBookings')}
                        booking={modals.rentalBookingModal.booking}
                        vehicles={data.vehicles}
                        rentalVehicles={data.rentalVehicles}
                        customers={data.customers}
                        jobs={data.jobs}
                        rentalEntities={data.businessEntities.filter(e => e.type === 'Rentals')}
                        selectedEntityId={selectedEntityId}
                    />
                </ModalSuspense>
            )}

            {modals.rentalConditionModal.isOpen && modals.rentalConditionModal.booking && (
                <ModalSuspense>
                    <RentalCheckInCheckOutModal 
                        isOpen={modals.rentalConditionModal.isOpen}
                        onClose={() => setters.setRentalConditionModal({isOpen: false, booking: null, mode: 'checkOut'})}
                        onSave={(b) => handleSaveItem(data.setRentalBookings, b, 'brooks_rentalBookings')}
                        booking={modals.rentalConditionModal.booking}
                        mode={modals.rentalConditionModal.mode}
                        rentalVehicle={data.rentalVehicles.find(rv => rv.id === modals.rentalConditionModal.booking!.rentalVehicleId)!}
                        vehicle={data.vehicles.find(v => v.id === modals.rentalConditionModal.booking!.rentalVehicleId)!}
                    />
                </ModalSuspense>
            )}

            {modals.rentalAgreementModal.isOpen && modals.rentalAgreementModal.booking && (
                <ModalSuspense>
                    <RentalAgreementModal 
                        isOpen={modals.rentalAgreementModal.isOpen}
                        onClose={() => setters.setRentalAgreementModal({isOpen: false, booking: null})}
                        booking={modals.rentalAgreementModal.booking}
                        rentalVehicle={data.rentalVehicles.find(rv => rv.id === modals.rentalAgreementModal.booking!.rentalVehicleId)}
                        vehicle={data.vehicles.find(v => v.id === modals.rentalAgreementModal.booking!.rentalVehicleId)}
                        customer={data.customers.find(c => c.id === modals.rentalAgreementModal.booking!.customerId)}
                        entity={data.businessEntities.find(e => e.id === modals.rentalAgreementModal.booking!.entityId)}
                    />
                </ModalSuspense>
            )}

            {modals.rentalReturnReportModal.isOpen && modals.rentalReturnReportModal.booking && (
                <ModalSuspense>
                    <RentalCheckInReportModal 
                        isOpen={modals.rentalReturnReportModal.isOpen}
                        onClose={() => setters.setRentalReturnReportModal({isOpen: false, booking: null})}
                        booking={modals.rentalReturnReportModal.booking}
                        rentalVehicle={data.rentalVehicles.find(rv => rv.id === modals.rentalReturnReportModal.booking!.rentalVehicleId)}
                        vehicle={data.vehicles.find(v => v.id === modals.rentalReturnReportModal.booking!.rentalVehicleId)}
                        customer={data.customers.find(c => c.id === modals.rentalReturnReportModal.booking!.customerId)}
                        entity={data.businessEntities.find(e => e.id === modals.rentalReturnReportModal.booking!.entityId)}
                    />
                </ModalSuspense>
            )}

            {modals.sorContractModal.isOpen && modals.sorContractModal.saleVehicle && (
                <ModalSuspense>
                    <SORContractModal 
                        isOpen={modals.sorContractModal.isOpen}
                        onClose={() => setters.setSorContractModal({isOpen: false, saleVehicle: null})}
                        saleVehicle={modals.sorContractModal.saleVehicle}
                        vehicle={data.vehicles.find(v => v.id === modals.sorContractModal.saleVehicle!.vehicleId)}
                        owner={data.customers.find(c => c.id === data.vehicles.find(v => v.id === modals.sorContractModal.saleVehicle!.vehicleId)?.customerId)}
                        entity={data.businessEntities.find(e => e.id === modals.sorContractModal.saleVehicle!.entityId)}
                    />
                </ModalSuspense>
            )}

            {modals.ownerStatementModal.isOpen && modals.ownerStatementModal.saleVehicle && (
                <ModalSuspense>
                    <OwnerStatementModal 
                        isOpen={modals.ownerStatementModal.isOpen}
                        onClose={() => setters.setOwnerStatementModal({isOpen: false, saleVehicle: null})}
                        saleVehicle={modals.ownerStatementModal.saleVehicle}
                        vehicle={data.vehicles.find(v => v.id === modals.ownerStatementModal.saleVehicle!.vehicleId)}
                        owner={data.customers.find(c => c.id === data.vehicles.find(v => v.id === modals.ownerStatementModal.saleVehicle!.vehicleId)?.customerId)}
                        entity={data.businessEntities.find(e => e.id === modals.ownerStatementModal.saleVehicle!.entityId)}
                    />
                </ModalSuspense>
            )}

            {modals.internalStatementModal.isOpen && modals.internalStatementModal.saleVehicle && (
                <ModalSuspense>
                    <InternalSaleStatementModal 
                        isOpen={modals.internalStatementModal.isOpen}
                        onClose={() => setters.setInternalStatementModal({isOpen: false, saleVehicle: null})}
                        saleVehicle={modals.internalStatementModal.saleVehicle}
                        vehicle={data.vehicles.find(v => v.id === modals.internalStatementModal.saleVehicle!.vehicleId)}
                        entity={data.businessEntities.find(e => e.id === modals.internalStatementModal.saleVehicle!.entityId)}
                    />
                </ModalSuspense>
            )}

            {modals.vehicleOrderFormModal?.isOpen && modals.vehicleOrderFormModal.saleVehicle && (
                <ModalSuspense>
                    <VehicleOrderFormModal 
                        isOpen={modals.vehicleOrderFormModal.isOpen}
                        onClose={() => setters.setVehicleOrderFormModal({isOpen: false, saleVehicle: null})}
                        saleVehicle={modals.vehicleOrderFormModal.saleVehicle}
                        vehicle={data.vehicles.find(v => v.id === modals.vehicleOrderFormModal.saleVehicle!.vehicleId)}
                        buyer={data.customers.find(c => c.id === modals.vehicleOrderFormModal.saleVehicle!.buyerCustomerId)}
                        entity={data.businessEntities.find(e => e.id === modals.vehicleOrderFormModal.saleVehicle!.entityId)}
                        taxRates={data.taxRates}
                    />
                </ModalSuspense>
            )}

            {modals.salesReportModal && (
                <ModalSuspense>
                    <SalesSummaryReportModal 
                        isOpen={modals.salesReportModal}
                        onClose={() => setters.setSalesReportModal(false)}
                        saleVehicles={data.saleVehicles}
                        vehicles={data.vehicles}
                        prospects={data.prospects}
                        entity={data.businessEntities.find(e => e.id === selectedEntityId)}
                    />
                </ModalSuspense>
            )}

            {modals.prospectsReportModal && (
                <ModalSuspense>
                    <PrintableProspectsReport 
                        isOpen={modals.prospectsReportModal}
                        onClose={() => setters.setProspectsReportModal(false)}
                        prospects={data.prospects}
                        saleVehicles={data.saleVehicles}
                        vehicles={data.vehicles}
                        customers={data.customers}
                    />
                </ModalSuspense>
            )}

            {modals.addSaleVehicleModalOpen && (
                <ModalSuspense>
                    <AddSaleVehicleModal 
                        isOpen={modals.addSaleVehicleModalOpen}
                        onClose={() => setters.setAddSaleVehicleModalOpen(false)}
                        onSave={(sv) => handleSaveItem(data.setSaleVehicles, sv, 'brooks_saleVehicles')}
                        entityId={selectedEntityId}
                        vehicles={data.vehicles}
                        customers={data.customers}
                        onAddCustomerAndVehicle={(c, v) => {
                            handleSaveItem(actions.setCustomers, c, 'brooks_customers');
                            handleSaveItem(actions.setVehicles, v, 'brooks_vehicles');
                        }}
                    />
                </ModalSuspense>
            )}

            {modals.manageSaleVehicleModal.isOpen && modals.manageSaleVehicleModal.saleVehicle && (
                <ModalSuspense>
                    <ManageSaleVehicleModal 
                        isOpen={modals.manageSaleVehicleModal.isOpen}
                        onClose={() => setters.setManageSaleVehicleModal({isOpen: false, saleVehicle: null})}
                        onSave={(sv) => handleSaveItem(data.setSaleVehicles, sv, 'brooks_saleVehicles')}
                        onSaleFinalized={(sv, inv) => {
                            handleSaveItem(data.setSaleVehicles, sv, 'brooks_saleVehicles');
                            handleSaveItem(data.setInvoices, inv, 'brooks_invoices');
                            setters.setManageSaleVehicleModal({isOpen: false, saleVehicle: null});
                            setters.setSalesInvoiceModal({isOpen: true, invoice: inv});
                        }}
                        onViewStatement={(sv) => setters.setOwnerStatementModal({ isOpen: true, saleVehicle: sv })}
                        onViewSORContract={(sv) => setters.setSorContractModal({ isOpen: true, saleVehicle: sv })}
                        onViewInternalStatement={(sv) => setters.setInternalStatementModal({ isOpen: true, saleVehicle: sv })}
                        onViewInvoice={(sv) => {
                            const inv = data.invoices.find(i => (sv.invoiceId && i.id === sv.invoiceId) || (sv.id && i.saleVehicleId === sv.id));
                            if (inv) {
                                setters.setSalesInvoiceModal({ isOpen: true, invoice: inv });
                            }
                        }}
                        onViewOrderForm={(sv) => setters.setVehicleOrderFormModal({ isOpen: true, saleVehicle: sv })}
                        saleVehicle={modals.manageSaleVehicleModal.saleVehicle}
                        
                        allJobs={data.jobs}
                        allEstimates={data.estimates}
                        allCustomers={data.customers}
                        allVehicles={data.vehicles}
                        allServicePackages={data.servicePackages}
                        allSaleOverheadPackages={data.saleOverheadPackages}
                        allInvoices={data.invoices}
                        allBatteryChargers={data.batteryChargers}
                        taxRates={data.taxRates}
                        businessEntities={data.businessEntities}
                        prospects={data.prospects}
                        onUpdateProspect={(p) => handleSaveItem(data.setProspects, p, 'brooks_prospects')}
                    />
                </ModalSuspense>
            )}

            {modals.prospectModal.isOpen && (
                <ModalSuspense>
                    <ProspectFormModal 
                        isOpen={modals.prospectModal.isOpen}
                        onClose={() => setters.setProspectModal({isOpen: false, prospect: null})}
                        onSave={(p) => handleSaveItem(data.setProspects, p, 'brooks_prospects')}
                        prospect={modals.prospectModal.prospect}
                        entityId={selectedEntityId}
                        saleVehicles={data.saleVehicles}
                        vehicles={data.vehicles}
                        customers={data.customers}
                        onSaveCustomer={(c) => handleSaveItem(actions.setCustomers, c, 'brooks_customers')}
                    />
                </ModalSuspense>
            )}

            {modals.estimateFormModal.isOpen && (
                <ModalSuspense>
                    <EstimateFormModal 
                        isOpen={modals.estimateFormModal.isOpen}
                        onClose={() => setters.setEstimateFormModal({isOpen: false, estimate: null})}
                        onSave={actions.handleSaveEstimate}
                        estimate={modals.estimateFormModal.estimate}
                        customers={data.customers}
                        onSaveCustomer={(c) => handleSaveItem(actions.setCustomers, c, 'brooks_customers')}
                        vehicles={data.vehicles}
                        onSaveVehicle={(v) => handleSaveItem(actions.setVehicles, v, 'brooks_vehicles')}
                        businessEntities={data.businessEntities}
                        taxRates={data.taxRates}
                        servicePackages={data.servicePackages}
                        parts={data.parts}
                        estimates={data.estimates}
                        currentUser={currentUser}
                        selectedEntityId={selectedEntityId}
                        onSavePart={(part) => handleSaveItem(data.setParts, part, 'brooks_parts')}
                        suppliers={data.suppliers}
                        discountCodes={data.discountCodes}
                    />
                </ModalSuspense>
            )}

            {modals.estimateViewModal.isOpen && modals.estimateViewModal.estimate && (
                <ModalSuspense>
                    <EstimateViewModal 
                        isOpen={true}
                        onClose={() => setters.setEstimateViewModal({isOpen: false, estimate: null})}
                        estimate={modals.estimateViewModal.estimate}
                        customer={data.customers.find(c => c.id === modals.estimateViewModal.estimate!.customerId)}
                        vehicle={data.vehicles.find(v => v.id === modals.estimateViewModal.estimate!.vehicleId)}
                        taxRates={data.taxRates}
                        servicePackages={data.servicePackages}
                        entityDetails={data.businessEntities.find(e => e.id === modals.estimateViewModal.estimate!.entityId)}
                        onApprove={actions.handleApproveEstimate}
                        onEmailSuccess={(est) => {
                            handleSaveItem(data.setEstimates, est, 'brooks_estimates');
                            actions.updateLinkedInquiryStatus(est.id, 'Sent');
                        }}
                        viewMode="internal"
                        parts={data.parts}
                        users={users}
                        currentUser={currentUser}
                        onCreateInquiry={(est) => setters.setInquiryModal({isOpen: true, inquiry: { linkedEstimateId: est.id, linkedCustomerId: est.customerId, linkedVehicleId: est.vehicleId, message: `Question regarding Estimate #${est.estimateNumber}` }})}
                        onScheduleEstimate={(est, inquiryId) => setters.setScheduleJobFromEstimateModal({isOpen: true, estimate: est, inquiryId})}
                        onEdit={(est) => setters.setEstimateFormModal({ isOpen: true, estimate: est })}
                    />
                </ModalSuspense>
            )}

            {modals.linkEstimateModal.isOpen && modals.linkEstimateModal.inquiry && (
                <ModalSuspense>
                    <LinkEstimateModal 
                        isOpen={true}
                        onClose={() => setters.setLinkEstimateModal({ isOpen: false, inquiry: null })}
                        inquiry={modals.linkEstimateModal.inquiry}
                        estimates={data.estimates}
                        customers={data.customers}
                        vehicles={data.vehicles}
                        onLinkExisting={async (estimateId) => {
                            const est = data.estimates.find(e => e.id === estimateId);
                            const inquiry = modals.linkEstimateModal.inquiry;
                            if (est && inquiry) {
                                const updatedEst = { ...est, linkedInquiryId: inquiry.id };
                                await handleSaveItem(data.setEstimates, updatedEst, 'brooks_estimates');
                                
                                const updatedInq = { 
                                    ...inquiry, 
                                    status: 'Quoted or Responded' as const, 
                                    linkedEstimateId: est.id,
                                    logs: [...(inquiry.logs || []), {
                                        id: crypto.randomUUID(),
                                        timestamp: new Date().toISOString(),
                                        userId: currentUser.id,
                                        actionType: 'Status Update',
                                        notes: `Status updated to Quoted or Responded via linking to Estimate #${est.estimateNumber}.`
                                    }]
                                };
                                await handleSaveItem(data.setInquiries, updatedInq, 'brooks_inquiries');
                            }
                        }}
                        onCreateNew={() => {
                            const inq = modals.linkEstimateModal.inquiry;
                            if (inq) {
                                // Save the inquiry first so vehicle/customer details are persisted
                                handleSaveItem(data.setInquiries, inq, 'brooks_inquiries');
                                const resolvedCustomerId = resolveCustomerFromInquiry(inq);
                                const resolvedVehicleId = resolveVehicleFromInquiry(inq);
                                setters.setEstimateFormModal({
                                    isOpen: true, 
                                    estimate: { 
                                        customerId: resolvedCustomerId, 
                                        vehicleId: resolvedVehicleId, 
                                        entityId: inq.entityId || selectedEntityId, 
                                        status: 'Draft', 
                                        linkedInquiryId: inq.id 
                                    } as Partial<T.Estimate>
                                });
                            }
                        }}
                        onSmartCreate={(prompt) => {
                            const inq = modals.linkEstimateModal.inquiry;
                            if (inq) {
                                setters.setSmartCreateInitialPrompt(prompt);
                                setters.setSmartCreateInquiryId(inq.id);
                                setters.setSmartCreateMode('estimate');
                                setters.setIsSmartCreateOpen(true);
                            }
                        }}
                    />
                </ModalSuspense>
            )}

            {modals.scheduleJobFromEstimateModal.isOpen && modals.scheduleJobFromEstimateModal.estimate && (() => {
                const estimate = modals.scheduleJobFromEstimateModal.estimate;
                if (!estimate) return null;

                const targetInquiryId = modals.scheduleJobFromEstimateModal.inquiryId || estimate.linkedInquiryId || data.inquiries.find(i => i.linkedEstimateId === estimate.id || (estimate.linkedInquiryId && i.id === estimate.linkedInquiryId))?.id;
                const inquiry = targetInquiryId ? data.inquiries.find(i => i.id === targetInquiryId) : undefined;

                let resolvedCustomerId = estimate.customerId;
                let resolvedVehicleId = estimate.vehicleId;

                if (inquiry) {
                    if (!resolvedCustomerId || !data.customers.some(c => c.id === resolvedCustomerId)) {
                        resolvedCustomerId = resolveCustomerFromInquiry(inquiry);
                    }
                    if (!resolvedVehicleId || !data.vehicles.some(v => v.id === resolvedVehicleId)) {
                        resolvedVehicleId = resolveVehicleFromInquiry(inquiry);
                    }
                }

                const effectiveEstimate: T.Estimate = {
                    ...estimate,
                    customerId: resolvedCustomerId || estimate.customerId,
                    vehicleId: resolvedVehicleId || estimate.vehicleId,
                };

                const activeCustomer = data.customers.find(c => c.id === resolvedCustomerId);
                const activeVehicle = data.vehicles.find(v => v.id === resolvedVehicleId);

                return (
                    <ModalSuspense>
                        <ScheduleJobFromEstimateModal 
                            isOpen={true}
                            onClose={() => setters.setScheduleJobFromEstimateModal({isOpen: false, estimate: null})}
                            onConfirm={async (job, est, options, extraJobs) => {
                                const originalEstimate = modals.scheduleJobFromEstimateModal.estimate;
                                if (!originalEstimate) return;

                                const targetInquiryId = modals.scheduleJobFromEstimateModal.inquiryId || originalEstimate.linkedInquiryId || data.inquiries.find(i => i.linkedEstimateId === originalEstimate?.id || (originalEstimate.linkedInquiryId && i.id === originalEstimate.linkedInquiryId))?.id;
                                let inquiry = targetInquiryId ? data.inquiries.find(i => i.id === targetInquiryId) : null;
                                
                                let finalCustId = est.customerId || resolvedCustomerId || job.customerId;
                                let finalVehId = est.vehicleId || resolvedVehicleId || job.vehicleId;

                                if (inquiry) {
                                    if (!finalCustId || !data.customers.some(c => c.id === finalCustId)) {
                                        finalCustId = resolveCustomerFromInquiry(inquiry);
                                    }
                                    if (!finalVehId || !data.vehicles.some(v => v.id === finalVehId)) {
                                        finalVehId = resolveVehicleFromInquiry(inquiry);
                                    }
                                }

                                const finalVehObj = data.vehicles.find(v => v.id === finalVehId);

                                if (originalEstimate.jobId) {
                                    const originJob = data.jobs.find(j => j.id === originalEstimate.jobId);
                                    if (originJob) {
                                        const updateNote = `
    [System]: Supplementary Estimate #${originalEstimate.estimateNumber} was converted to a separate Job #${job.id} scheduled for ${formatReadableDate(job.scheduledDate)}.`;
                                        const updatedOriginJob = {
                                            ...originJob,
                                            notes: (originJob.notes || '') + updateNote
                                        };
                                        await handleSaveItem(data.setJobs, updatedOriginJob, 'brooks_jobs');
                                    }
                                }

                                const jobToSave = {
                                    ...job,
                                    customerId: finalCustId || job.customerId,
                                    vehicleId: finalVehId || job.vehicleId,
                                    vehicleRegistration: finalVehObj?.registration || job.vehicleRegistration || '',
                                    createdByUserId: currentUser.id,
                                    estimateId: est.id,
                                };

                                await handleSaveItem(data.setJobs, jobToSave, 'brooks_jobs');
                                
                                if (extraJobs && extraJobs.length > 0) {
                                    for (const extraJob of extraJobs) {
                                        await handleSaveItem(data.setJobs, { 
                                            ...extraJob, 
                                            customerId: finalCustId || extraJob.customerId,
                                            vehicleId: finalVehId || extraJob.vehicleId,
                                            vehicleRegistration: finalVehObj?.registration || extraJob.vehicleRegistration || '',
                                            createdByUserId: currentUser.id 
                                        }, 'brooks_jobs');
                                    }
                                }

                                const estToSave: T.Estimate = {
                                    ...est,
                                    customerId: finalCustId || est.customerId,
                                    vehicleId: finalVehId || est.vehicleId,
                                    status: 'Converted to Job' as const,
                                    jobId: jobToSave.id,
                                };
                                
                                await handleSaveItem(data.setEstimates, estToSave, 'brooks_estimates');

                                // SYNC PURCHASE ORDERS using the unified rules
                                await workshopActions.syncPurchaseOrdersFromEstimate(estToSave, { forceNew: true });
                                
                                if (inquiry) {
                                    const updatedInquiry = {
                                        ...inquiry, 
                                        status: 'Scheduled' as const,
                                        linkedJobId: jobToSave.id,
                                        expectedScheduledDate: jobToSave.scheduledDate || inquiry.expectedScheduledDate,
                                        linkedCustomerId: finalCustId || inquiry.linkedCustomerId,
                                        linkedVehicleId: finalVehId || inquiry.linkedVehicleId,
                                        logs: [...(inquiry.logs || []), {
                                            id: crypto.randomUUID(),
                                            timestamp: new Date().toISOString(),
                                            userId: 'System',
                                            actionType: 'Job Scheduled',
                                            notes: `Job #${jobToSave.id} scheduled for ${formatReadableDate(jobToSave.scheduledDate)}. Customer & Vehicle records synced.`
                                        }]
                                    };
                                    await handleSaveItem(data.setInquiries, updatedInquiry, 'brooks_inquiries');
                                }

                                // Modal handles its own closing/success state now
                                
                                const extraJobMsg = extraJobs && extraJobs.length > 0 ? ` plus ${extraJobs.length} linked job(s)` : '';
                                
                                let emailMsg = '';
                                const customer = data.customers.find(c => c.id === (finalCustId || est.customerId));
                                const vehicle = data.vehicles.find(v => v.id === (finalVehId || est.vehicleId));

                                if (customer && customer.email) {
                                    const emailAddress = customer.email;
                                    const vehicleName = vehicle ? `${vehicle.make} ${vehicle.model} (${vehicle.registration})` : 'your vehicle';
                                    const entity = data.businessEntities.find(e => e.id === est.entityId) || data.businessEntities[0];
                                    
                                    const emailBody = `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">` +
                                        `<h2 style="color: #4f46e5;">Job Scheduled Confirmation</h2>` +
                                        `<p>Dear ${customer.forename || customer.companyName || 'Customer'},</p>` +
                                        `<p>We are pleased to confirm that your job for <strong>${vehicleName}</strong> (Estimate #${est.estimateNumber}) has been successfully scheduled.</p>` +
                                        `<div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; margin: 20px 0;">` +
                                        `<p style="margin: 0;"><strong>Scheduled Start Date:</strong> ${formatReadableDate(jobToSave.scheduledDate)}</p>` +
                                        `</div>` +
                                        `<p>If you need to make any changes or have any questions, please don't hesitate to contact us.</p>` +
                                        `<p>Best regards,<br/><strong>${entity?.name || 'The Service Team'}</strong></p>` +
                                        `</div>`;

                                    try {
                                        await sendOutboundEmail({
                                            to: emailAddress,
                                            fromName: entity?.name || 'Service Team',
                                            fromEmail: entity?.email || 'noreply@ourworkshop.com',
                                            subject: `Job Scheduled: ${vehicleName}`,
                                            body: emailBody,
                                        });
                                        emailMsg = `\n\nA confirmation email has been automatically sent to ${emailAddress}.`;
                                    } catch (e) {
                                        emailMsg = `\n\n(Note: Failed to automatically send confirmation email to ${emailAddress})`;
                                    }
                                }
                                
                                setConfirmation({
                                    isOpen: true, 
                                    title: 'Job Scheduled', 
                                    message: `Job #${jobToSave.id} has been scheduled for ${formatReadableDate(jobToSave.scheduledDate)}${extraJobMsg}. Customer & Vehicle records generated/synced. Purchase orders have been synchronized according to the latest rules.${emailMsg}`,
                                    type: 'success'
                                });
                            }}
                            estimate={effectiveEstimate}
                            inquiry={inquiry}
                            customer={activeCustomer}
                            vehicle={activeVehicle}
                            jobs={data.jobs}
                            vehicles={data.vehicles}
                            parts={data.parts}
                            maxDailyCapacityHours={data.businessEntities.find(e => e.id === estimate.entityId)?.dailyCapacityHours || 40}
                            businessEntities={data.businessEntities}
                            customers={data.customers}
                            absenceRequests={data.absenceRequests}
                            onEditJob={(jobId) => { setters.setSelectedJobId(jobId); setters.setIsEditJobModalOpen(true); }}
                        />
                    </ModalSuspense>
                );
            })()}

            {modals.scheduleEmailModal.isOpen && (
                <ModalSuspense>
                    <ScheduleConfirmationEmailModal 
                        isOpen={modals.scheduleEmailModal.isOpen}
                        onClose={() => setters.setScheduleEmailModal({isOpen: false, data: null})}
                        onSend={async (recipients, subject, body) => {
                            try {
                                const entity = data.businessEntities.find(e => e.id === selectedEntityId) || data.businessEntities[0];
                                await sendOutboundEmail({
                                    to: recipients,
                                    fromName: entity?.name || 'Brookspeed',
                                    fromEmail: entity?.email || 'info@brookspeed.com',
                                    subject: subject,
                                    body: body
                                });
                                setters.setScheduleEmailModal({isOpen: false, data: null});
                                setConfirmation({isOpen: true, title: 'Email Sent', message: `Booking confirmation email sent to ${recipients}.`, type: 'success'});
                            } catch (error: any) {
                                setConfirmation({isOpen: true, title: 'Failed to Send Email', message: `Error: ${error.message}`, type: 'warning'});
                            }
                        }}
                        data={modals.scheduleEmailModal.data}
                    />
                </ModalSuspense>
            )}

            {modals.exportModal.isOpen && (
                <ModalSuspense>
                    <NominalCodeExportModal 
                        isOpen={modals.exportModal.isOpen}
                        onClose={() => setters.setExportModal({isOpen: false, type: 'invoices', items: []})}
                        type={modals.exportModal.type as any}
                        items={modals.exportModal.items}
                        nominalCodes={data.nominalCodes}
                        nominalCodeRules={data.nominalCodeRules}
                        customers={data.customers}
                        vehicles={data.vehicles}
                        taxRates={data.taxRates}
                        suppliers={data.suppliers}
                    />
                </ModalSuspense>
            )}

            {modals.inquiryModal.isOpen && (
                <ModalSuspense>
                    <InquiryFormModal
                        isOpen={modals.inquiryModal.isOpen}
                        onClose={() => setters.setInquiryModal({ isOpen: false, inquiry: null })}
                        onSave={(inq, closeModal = true) => { 
                            handleSaveItem(data.setInquiries, inq, 'brooks_inquiries');
                            if (closeModal) {
                                setters.setInquiryModal({ isOpen: false, inquiry: null });
                            }
                        }}
                        inquiry={modals.inquiryModal.inquiry}
                        users={users}
                        customers={data.customers}
                        vehicles={data.vehicles}
                        estimates={data.estimates}
                        onViewEstimate={(est) => setters.setEstimateViewModal({ isOpen: true, estimate: est })}
                        onScheduleEstimate={(est, inqId) => setters.setScheduleJobFromEstimateModal({ isOpen: true, estimate: est, inquiryId: inqId })}
                        onEditEstimate={(est) => setters.setEstimateFormModal({ isOpen: true, estimate: est })}
                        updateEstimate={(est) => handleSaveItem(data.setEstimates, est, 'brooks_estimates')}
                        onAddNewCustomer={() => setters.setCustomerModal({ isOpen: true, customerId: null })}
                        onViewCustomer={(customerId) => {
                            setters.setInquiryModal({ isOpen: false, inquiry: null });
                            setters.setCustomerModal({ isOpen: true, customerId });
                        }}
                        onViewVehicle={(vehicleId) => {
                            setters.setInquiryModal({ isOpen: false, inquiry: null });
                            setters.setVehicleModal({ isOpen: true, vehicleId });
                        }}
                        onCreateNewEstimate={(inq) => {
                            // Save the inquiry first so vehicle/customer details are persisted
                            // before we resolve the vehicle and customer, and open the estimate form.
                            handleSaveItem(data.setInquiries, inq, 'brooks_inquiries');
                            setters.setInquiryModal({ isOpen: false, inquiry: null });
                            const resolvedCustomerId = resolveCustomerFromInquiry(inq);
                            const resolvedVehicleId = resolveVehicleFromInquiry(inq);
                            setters.setEstimateFormModal({
                                isOpen: true, 
                                estimate: { 
                                    customerId: resolvedCustomerId, 
                                    vehicleId: resolvedVehicleId, 
                                    entityId: inq.entityId || selectedEntityId, 
                                    status: 'Draft', 
                                    linkedInquiryId: inq.id 
                                } as Partial<T.Estimate>
                            });
                        }}
                        onSmartCreateEstimate={(inq, prompt) => {
                            // Save inquiry first so SmartCreateJobModal can access
                            // the latest vehicle/customer details via linkedInquiry
                            handleSaveItem(data.setInquiries, inq, 'brooks_inquiries');
                            setters.setInquiryModal({ isOpen: false, inquiry: null });
                            setters.setSmartCreateInitialPrompt(prompt);
                            setters.setSmartCreateInquiryId(inq.id);
                            setters.setSmartCreateMode('estimate');
                            setters.setIsSmartCreateOpen(true);
                        }}
                    />
                </ModalSuspense>
            )}

            {modals.checkInJob && (
                <ModalSuspense>
                    <CheckInModal 
                        isOpen={!!modals.checkInJob}
                        onClose={() => setters.setCheckInJob(null)}
                        onSave={(updatedJob) => handleSaveItem(data.setJobs, updatedJob, 'brooks_jobs')}
                        servicePackages={data.servicePackages}
                        taxRates={data.taxRates}
                        vehicle={data.vehicles.find(v => v.id === modals.checkInJob?.vehicleId) || null}
                        onCheckInAdditions={async (updatedJob, { packages, checks, customExtra }) => {
                            const standardTaxRateId = (data.taxRates || []).find(t => t.code === 'T1')?.id || '';
                            const t99RateId = (data.taxRates || []).find(t => t.code === 'T99')?.id;
                            const newLineItems: T.EstimateLineItem[] = [];
                            const newOverrides: T.EstimateOverrideRecord[] = [];

                            for (const pkg of packages) {
                                const { net, vat } = calculatePackagePrices(pkg, data.taxRates || []);
                                const gross = Math.round((net + vat) * 100) / 100;
                                newLineItems.push({
                                    id: crypto.randomUUID(),
                                    description: pkg.name || 'Service Package',
                                    quantity: 1,
                                    unitPrice: net,
                                    unitCost: 0,
                                    isLabor: false,
                                    taxCodeId: pkg.taxCodeId || standardTaxRateId,
                                    servicePackageId: pkg.id,
                                    servicePackageName: pkg.name,
                                    isPackageComponent: false,
                                    isOptional: false,
                                    preCalculatedVat: pkg.taxCodeId === t99RateId ? vat : undefined,
                                });
                                for (const costItem of (pkg.costItems || [])) {
                                    newLineItems.push({
                                        ...costItem,
                                        id: crypto.randomUUID(),
                                        servicePackageId: pkg.id,
                                        servicePackageName: pkg.name,
                                        isPackageComponent: true,
                                    });
                                }
                                newOverrides.push(createEstimateOverrideRecord(
                                    currentUser.id,
                                    'check_in',
                                    `Authorized service package at check-in: ${pkg.name}`,
                                    gross,
                                    pkg.name
                                ));
                            }

                            for (const checkText of checks) {
                                newLineItems.push({
                                    id: crypto.randomUUID(),
                                    description: `Check / Investigate: ${checkText}`,
                                    quantity: 1,
                                    unitPrice: 0,
                                    unitCost: 0,
                                    isLabor: true,
                                    taxCodeId: standardTaxRateId,
                                });
                            }

                            if (customExtra && customExtra.description) {
                                newOverrides.push(createEstimateOverrideRecord(
                                    currentUser.id,
                                    'check_in',
                                    `Authorized at vehicle check-in: ${customExtra.description}`,
                                    customExtra.deltaGross,
                                    customExtra.description
                                ));
                            }

                            const linkedEst = (data.estimates || []).find(
                                e => e.id === updatedJob.estimateId || e.jobId === updatedJob.id
                            );
                            if (linkedEst) {
                                const nextEst: T.Estimate = {
                                    ...linkedEst,
                                    lineItems: [...(linkedEst.lineItems || []), ...newLineItems],
                                    authorizedOverrides: [...(linkedEst.authorizedOverrides || []), ...newOverrides],
                                };
                                await handleSaveItem(data.setEstimates, nextEst, 'brooks_estimates');
                            } else if (newLineItems.length > 0) {
                                const jobWithItems: T.Job = {
                                    ...updatedJob,
                                    lineItems: [...(updatedJob.lineItems || []), ...newLineItems],
                                };
                                await handleSaveItem(data.setJobs, jobWithItems, 'brooks_jobs');
                            }
                        }}
                        job={modals.checkInJob}
                    />
                </ModalSuspense>
            )}

            {modals.checkOutJob && (
                <ModalSuspense>
                    <CheckOutModal 
                        isOpen={!!modals.checkOutJob}
                        onClose={() => setters.setCheckOutJob(null)}
                        onSave={(updatedJob) => {
                            if (!updatedJob.id.startsWith('INV-') && !updatedJob.id.startsWith('temp_job_')) {
                                handleSaveItem(data.setJobs, updatedJob, 'brooks_jobs');
                            }
                        }}
                        job={modals.checkOutJob}
                        invoice={(modals.checkOutJob?.invoiceId ? data.invoices.find(i => i.id === modals.checkOutJob!.invoiceId) : null) || data.invoices.find(i => i.jobId === modals.checkOutJob!.id || i.id === modals.checkOutJob!.id) || null}
                        vehicle={data.vehicles.find(v => v.id === modals.checkOutJob!.vehicleId) || null}
                        customer={data.customers.find(c => c.id === modals.checkOutJob!.customerId) || null}
                        onUpdateInvoice={(inv) => handleSaveItem(data.setInvoices, inv, 'brooks_invoices')}
                        taxRates={data.taxRates}
                    />
                </ModalSuspense>
            )}

            {modals.customerModal?.isOpen && (
                <ModalSuspense>
                    <CustomerFormModal
                        isOpen={modals.customerModal.isOpen}
                        onClose={() => setters.setCustomerModal({ isOpen: false, customerId: null })}
                        onSave={async (c) => {
                            await handleSaveItem(actions.setCustomers, c, 'brooks_customers');
                            setters.setCustomerModal({ isOpen: false, customerId: null });
                        }}
                        customer={data.customers.find(c => c.id === modals.customerModal.customerId) || null}
                        existingCustomers={data.customers}
                        jobs={data.jobs}
                        vehicles={data.vehicles}
                        estimates={data.estimates}
                        invoices={data.invoices}
                        onViewVehicle={(vehicleId, customerId) => { setters.setCustomerModal({ isOpen: false, customerId: null }); setters.setVehicleModal({ isOpen: true, vehicleId: vehicleId, initialCustomerId: customerId }); }}
                        onViewInquiry={(inquiry) => { setters.setCustomerModal({ isOpen: false, customerId: null }); setters.setInquiryModal({ isOpen: true, inquiry }); }}
                    />
                </ModalSuspense>
            )}

            {modals.vehicleModal?.isOpen && (
                <ModalSuspense>
                    <VehicleFormModal
                        isOpen={modals.vehicleModal.isOpen}
                        onClose={() => setters.setVehicleModal({ isOpen: false, vehicleId: null })}
                        onSave={(v) => {
                            handleSaveItem(actions.setVehicles, v, 'brooks_vehicles');
                            setters.setVehicleModal({ isOpen: false, vehicleId: null });
                        }}
                        vehicle={data.vehicles.find(v => v.id === modals.vehicleModal.vehicleId) || null}
                        initialCustomerId={modals.vehicleModal.initialCustomerId || undefined}
                        customers={data.customers}
                        onSaveCustomer={(c) => {
                            handleSaveItem(actions.setCustomers, c, 'brooks_customers');
                            setters.setCustomerModal({ isOpen: false, customerId: null });
                        }}
                        jobs={data.jobs}
                        estimates={data.estimates}
                        invoices={data.invoices}
                        purchaseOrders={data.purchaseOrders}
                        onViewJob={(jobId) => { setters.setVehicleModal({ isOpen: false, vehicleId: null }); setters.setSelectedJobId(jobId); setters.setIsEditJobModalOpen(true); }}
                        onViewEstimate={(estimate) => { setters.setVehicleModal({ isOpen: false, vehicleId: null }); setters.setEstimateViewModal({ isOpen: true, estimate: estimate }); }}
                        onViewInvoice={(invoice) => { setters.setVehicleModal({ isOpen: false, vehicleId: null }); setters.setViewInvoiceModal({ isOpen: true, invoice: invoice }); }}
                        onViewCustomer={(customerId) => { setters.setVehicleModal({ isOpen: false, vehicleId: null }); setters.setCustomerModal({ isOpen: true, customerId: customerId }); }}
                        onOpenPurchaseOrder={(po) => { setters.setVehicleModal({ isOpen: false, vehicleId: null }); setters.setViewPoModal({ isOpen: true, po }); }}
                        onViewInquiry={(inquiry) => { setters.setVehicleModal({ isOpen: false, vehicleId: null }); setters.setInquiryModal({ isOpen: true, inquiry }); }}
                        vehicles={data.vehicles}
                    />
                </ModalSuspense>
            )}

            {modals.partModal.isOpen && (
                <ModalSuspense>
                    <PartFormModal
                        isOpen={modals.partModal.isOpen}
                        onClose={() => setters.setPartModal({ isOpen: false, part: null, targetLineItemId: undefined })}
                        onSave={actions.handleSavePart}
                        part={modals.partModal.part}
                        suppliers={data.suppliers}
                        taxRates={data.taxRates}
                    />
                </ModalSuspense>
            )}

            {modals.vehicleHistoryReportModal?.isOpen && modals.vehicleHistoryReportModal?.vehicleId && (
                <ModalSuspense>
                    <VehicleHistoryReportModal 
                        isOpen={modals.vehicleHistoryReportModal.isOpen}
                        onClose={() => setters.setVehicleHistoryReportModal({isOpen: false, vehicleId: null})}
                        vehicleId={modals.vehicleHistoryReportModal.vehicleId}
                    />
                </ModalSuspense>
            )}

            {modals.isAssistantOpen && (
                <ModalSuspense>
                    <LiveAssistant 
                        isOpen={modals.isAssistantOpen}
                        onClose={() => setters.setIsAssistantOpen(false)}
                        jobId={modals.assistantContextJobId || null}
                        onAddNote={handleAddJobNote}
                        onAddCustomerNote={handleAddCustomerNote}
                        customers={data.customers}
                    />
                </ModalSuspense>
            )}

            {modals.isBookingAssistantOpen && (
                <ModalSuspense>
                    <ReceptionistBookingModal
                        isOpen={modals.isBookingAssistantOpen}
                        onClose={() => { setters.setIsBookingAssistantOpen(false); setters.setBookingAssistantInitialDate(null); }}
                        initialMode={modals.bookingAssistantInitialMode || 'receptionist'}
                        initialDate={modals.bookingAssistantInitialDate}
                        onJobCreate={async (jobData, estimateData) => {
                            await handleSaveItem(data.setJobs, { ...jobData, createdByUserId: currentUser.id }, 'brooks_jobs');
                            if (estimateData) {
                                await handleSaveItem(data.setEstimates, estimateData, 'brooks_estimates');
                                if (estimateData.estimateNumber && estimateData.id !== estimateData.estimateNumber) {
                                    await handleSaveItem(data.setEstimates, { ...estimateData, id: estimateData.estimateNumber }, 'brooks_estimates');
                                }
                                await workshopActions.syncPurchaseOrdersFromEstimate(estimateData, { forceNew: true });
                            }
                            setters.setIsBookingAssistantOpen(false);
                        }}
                        onVehicleAndJobCreate={async (c, v, j, estimateData) => {
                            await handleSaveItem(actions.setCustomers, c, 'brooks_customers');
                            await handleSaveItem(actions.setVehicles, v, 'brooks_vehicles');
                            await handleSaveItem(data.setJobs, { ...j, createdByUserId: currentUser.id }, 'brooks_jobs');
                            if (estimateData) {
                                await handleSaveItem(data.setEstimates, estimateData, 'brooks_estimates');
                                if (estimateData.estimateNumber && estimateData.id !== estimateData.estimateNumber) {
                                    await handleSaveItem(data.setEstimates, { ...estimateData, id: estimateData.estimateNumber }, 'brooks_estimates');
                                }
                                await workshopActions.syncPurchaseOrdersFromEstimate(estimateData, { forceNew: true });
                            }
                            setters.setIsBookingAssistantOpen(false);
                        }}
                        onEstimateCreate={async (estData) => {
                            await handleSaveItem(data.setEstimates, estData, 'brooks_estimates');
                            setters.setIsBookingAssistantOpen(false);
                        }}
                        onVehicleAndEstimateCreate={async (c, v, e) => {
                            await handleSaveItem(actions.setCustomers, c, 'brooks_customers');
                            await handleSaveItem(actions.setVehicles, v, 'brooks_vehicles');
                            await handleSaveItem(data.setEstimates, e, 'brooks_estimates');
                            setters.setIsBookingAssistantOpen(false);
                        }}
                    />
                </ModalSuspense>
            )}
        </>
    );
};
interface PurchaseOrderViewModalProps {
    isOpen: boolean;
    onClose: () => void;
    purchaseOrder: T.PurchaseOrder;
    onUpdate: (updatedPO: T.PurchaseOrder) => Promise<void>;
    onSend: (poId: string) => void;
    // Add '?' to make these optional for PurchaseOrdersTab.tsx
    onEditPart?: (part: any) => void; 
    handleSaveItem?: (
        setter: Dispatch<SetStateAction<any[]>>, 
        item: any, 
        collectionOverride?: string
    ) => Promise<void>;
}

export default AppModals;
