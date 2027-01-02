import React, { useCallback } from 'react';
import { useData } from '../state/DataContext';
import { useApp } from '../state/AppContext';
import * as T from '../../types';
import { generateSequenceId, saveDocument, deleteDocument, getAll } from '../db';
import { formatDate, splitJobIntoSegments } from '../utils/dateUtils';
import { calculateJobStatus, calculateJobPartsStatus } from '../utils/jobUtils';
import useToaster from '../../hooks/useToaster';
import { getCustomerDisplayName, generateCustomerId } from '../utils/customerUtils';
import { formatTitleCase } from '../../utils/formatUtils';

const syncingJobs = new Set<string>();

export const useWorkshopActions = (handleGenerateInvoice?: (jobId: string) => void) => {
    const data = useData();
    const { currentUser, setConfirmation } = useApp();
    const { showSuccess, showError } = useToaster();
    
    const { 
        jobs, setJobs,
        estimates, setEstimates,
        purchaseOrders, setPurchaseOrders,
        inquiries, setInquiries,
        parts, setParts,
        businessEntities, 
        vehicles, setVehicles,
        customers, setCustomers, servicePackages
    } = data;

    const resolveSupplierId = useCallback((li: T.EstimateLineItem) => {
        // 1. Explicitly set on line item
        if (li.supplierId && li.supplierId !== '') return li.supplierId;

        // 2. Default on Part record
        const part = parts.find(p => p.id === li.partId || (p.partNumber === li.partNumber && p.partNumber));
        if (part?.defaultSupplierId) return part.defaultSupplierId;

        // 3. From original Service Package definition
        if (li.servicePackageId) {
            const pkg = servicePackages.find(p => p.id === li.servicePackageId);
            const costItem = pkg?.costItems?.find(ci => 
                (ci.partNumber === li.partNumber && li.partNumber) || 
                (ci.description === li.description && li.description)
            );
            if (costItem?.supplierId) return costItem.supplierId;
        }

        return null;
    }, [parts, servicePackages]);

    const getCollectionName = (item: any): string => {
        if ('estimateNumber' in item) return 'brooks_estimates';
        if ('vehicleRegistrationRef' in item || 'supplierId' in item || 'purchaseOrderLineItemId' in item) return 'brooks_purchaseOrders';
        if ('takenByUserId' in item) return 'brooks_inquiries';
        if ('segments' in item) return 'brooks_jobs';
        if ('costItems' in item) return 'brooks_servicePackages';
        if ('stockQuantity' in item && 'partNumber' in item) return 'brooks_parts';
        if ('forename' in item && 'surname' in item) return 'brooks_customers';
        if ('registration' in item && 'make' in item) return 'brooks_vehicles';
        if ('contactName' in item) return 'brooks_suppliers';
        if ('sections' in item && 'isDefault' in item) return 'brooks_inspectionTemplates';
        return 'brooks_items';
    };

    const handleSaveItem = async <Type extends { id: string }>(
        setter: React.Dispatch<React.SetStateAction<Type[]>>,
        item: Type,
        collectionOverride?: string
    ) => {
        const col = collectionOverride || getCollectionName(item);

        // 1. Update local state immediately for responsiveness
        setter(prev => {
            const index = prev.findIndex(i => i.id === item.id);
            if (index >= 0) {
                const newArr = [...prev];
                newArr[index] = { ...newArr[index], ...item };
                return newArr;
            } else {
                return [...prev, item];
            }
        });

        // 2. Persist to Firestore (Independent of React batching)
        try {
            await saveDocument(col, item);
            return item;
        } catch (error) {
            console.error(`[handleSaveItem Error] Failed to persist to ${col}:`, error);
            throw error;
        }
    };

    const handleDeleteJob = async (jobId: string) => {
        const job = jobs.find(j => j.id === jobId);
        if (job) {
             // To give hours back to the scheduler, we must unallocate all segments
             const unallocatedSegments = (job.segments || []).map(s => ({
                 ...s,
                 status: 'Unallocated' as const,
                 engineerId: null,
                 allocatedLift: null,
                 scheduledStartSegment: null,
                 date: null
             }));

             // If vehicle is already on site, move to Awaiting Collection since job is cancelled
             const nextVehicleStatus = job.vehicleStatus === 'On Site' ? 'Awaiting Collection' : job.vehicleStatus;

             const updatedJob: T.Job = { 
                 ...job, 
                 status: 'Cancelled',
                 segments: unallocatedSegments,
                 vehicleStatus: nextVehicleStatus
             };
             
             await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
             
             setConfirmation({
                 isOpen: true,
                 title: 'Job Cancelled',
                 message: job.vehicleStatus === 'On Site' 
                    ? `Job #${jobId} cancelled. Vehicle moved to 'Awaiting Collection' since it was on site.`
                    : `Job #${jobId} has been cancelled and its scheduled hours have been released.`,
                 type: 'success'
             });
        }
    };

    const handleDeletePurchaseOrder = async (purchaseOrderId: string) => {
        const poToDelete = purchaseOrders.find(p => p.id === purchaseOrderId);
        if (!poToDelete) {
            console.error("Purchase order to delete not found");
            setConfirmation({isOpen: true, title: 'Error', message: 'Could not find the purchase order to delete.', type: 'error'});
            return;
        }
    
        if (poToDelete.jobId) {
            const associatedJob = jobs.find(j => j.id === poToDelete.jobId);
            if (associatedJob) {
                const updatedPurchaseOrderIds = (associatedJob.purchaseOrderIds || []).filter(id => id !== purchaseOrderId);
                let updatedJob = { ...associatedJob, purchaseOrderIds: updatedPurchaseOrderIds };
                
                const associatedEstimate = estimates.find(e => e.id === associatedJob?.estimateId);
                if (associatedEstimate) {
                    const poLineItemIds = new Set((poToDelete.lineItems || []).map(li => li.id));
                    const updatedEstimateLineItems = (associatedEstimate.lineItems || []).map(li => {
                        if (li.purchaseOrderLineItemId && poLineItemIds.has(li.purchaseOrderLineItemId)) {
                            const { purchaseOrderLineItemId, ...rest } = li;
                            return rest;
                        }
                        return li;
                    });
                    const updatedEstimate = { ...associatedEstimate, lineItems: updatedEstimateLineItems };
                    await handleSaveItem(setEstimates, updatedEstimate, 'brooks_estimates');
                }
                
                await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
            }
        }
        
        await deleteDocument('brooks_purchaseOrders', purchaseOrderId);
        
        setPurchaseOrders(prev => prev.filter(p => p.id !== purchaseOrderId));
    
        showSuccess(`Purchase Order #${purchaseOrderId} has been permanently deleted.`);
    };

    const updateLinkedInquiryStatus = async (estimateId: string, newStatus: T.Inquiry['status'] | 'Sent' | 'Approved' | 'Declined', extraUpdates: Partial<T.Inquiry> = {}) => {
        const targetInquiry = inquiries.find(i => i.linkedEstimateId === estimateId && i.status !== 'Closed');
        const targetStatus = newStatus === 'Sent' ? 'Waiting on Customer' : (newStatus === 'Approved' ? 'Online Approved' : (newStatus === 'Declined' ? (targetInquiry?.status || 'Waiting on Customer') : newStatus));
        
        if (targetInquiry) {
            let updatedLogs = targetInquiry.logs || [];
            let updatedFollowUpDate = targetInquiry.followUpDate;

            if (newStatus === 'Sent') {
                extraUpdates.actionStatus = 'Estimate Sent';
                const now = new Date();
                const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const dateString = now.toLocaleDateString();
                updatedLogs = [...updatedLogs, {
                    id: crypto.randomUUID(),
                    timestamp: now.toISOString(),
                    userId: currentUser?.id || 'system',
                    actionType: 'Estimate Sent',
                    notes: `Estimate sent at ${timeString} on ${dateString}`
                }];
            } else if (newStatus === 'Approved') {
                extraUpdates.actionStatus = 'Estimate Approved';
            } else if (newStatus === 'Declined') {
                extraUpdates.actionStatus = 'Estimate Rejected';
            }

            if (targetStatus === 'Waiting on Customer' && targetInquiry.status !== 'Waiting on Customer') {
                const fDate = new Date();
                fDate.setDate(fDate.getDate() + 3);
                updatedFollowUpDate = fDate.toISOString().split('T')[0];

                updatedLogs = [...updatedLogs, {
                    id: crypto.randomUUID(),
                    timestamp: new Date().toISOString(),
                    userId: currentUser?.id || 'system',
                    actionType: 'Status Update',
                    notes: `Status changed to Waiting on Customer.`
                }];
            }

            await handleSaveItem(setInquiries, { ...targetInquiry, status: targetStatus, logs: updatedLogs, followUpDate: updatedFollowUpDate, ...extraUpdates } as T.Inquiry);
        } else if (targetStatus === 'Waiting on Customer') {
            const estimate = estimates.find(e => e.id === estimateId);
            if (estimate) {
                const customer = customers.find(c => c.id === estimate.customerId);
                const vehicle = vehicles.find(v => v.id === estimate.vehicleId);
                const newInquiry: T.Inquiry = {
                    id: crypto.randomUUID(),
                    entityId: estimate.entityId,
                    createdAt: new Date().toISOString(),
                    fromName: customer ? getCustomerDisplayName(customer) : 'Unknown Customer',
                    fromContact: customer?.email || customer?.mobile || 'N/A',
                    message: `Estimate #${estimate.estimateNumber} sent to customer.`,
                    takenByUserId: currentUser?.id || 'system',
                    status: 'Waiting on Customer',
                    linkedCustomerId: estimate.customerId,
                    linkedVehicleId: estimate.vehicleId,
                    linkedEstimateId: estimate.id,
                    actionNotes: `Auto-generated when Estimate #${estimate.estimateNumber} was sent.`,
                    ...extraUpdates
                };
                await handleSaveItem(setInquiries, newInquiry, 'brooks_inquiries');
            }
        }
    };

    const getMaxPONumber = () => {
        const poNumbers = (purchaseOrders || []).map(po => {
            // Match digits from the end of the ID
            const numPart = po.id.match(/\d+$/);
            return numPart ? parseInt(numPart[0], 10) : 0;
        });
        const currentMax = Math.max(0, ...poNumbers);
        // Ensure we at least start from a reasonable floor if collection is empty
        return currentMax > 0 ? currentMax : 1000; 
    };

    const syncPurchaseOrdersFromEstimate = async (estimate: T.Estimate, options?: { forceNew?: boolean }) => {
        if (!estimate || !estimate.jobId) {
            console.warn("⚠️ syncPurchaseOrdersFromEstimate: Missing estimate or jobId", estimate);
            return;
        }

        if (syncingJobs.has(estimate.jobId)) {
            console.log(`⏩ Sync already in progress for job ${estimate.jobId}, skipping.`);
            return;
        }

        syncingJobs.add(estimate.jobId);
        console.log(`🔄 Starting PO Sync for Job: ${estimate.jobId} (ForceNew: ${!!options?.forceNew})`);

        try {
            let livePurchaseOrders = purchaseOrders || [];
            const poSyncTsKey = 'brooks_sync_ts_v2_brooks_purchaseOrders';
            const lastPoSync = Number((typeof localStorage !== 'undefined' && localStorage.getItem(poSyncTsKey)) || 0);
            const shouldFetchLivePOs = Boolean(options?.forceNew) || !lastPoSync || (Date.now() - lastPoSync > 2 * 60 * 1000);
            if (shouldFetchLivePOs) {
                try {
                    const fetchedPOs = await getAll<T.PurchaseOrder>('brooks_purchaseOrders');
                    if (Array.isArray(fetchedPOs)) {
                        livePurchaseOrders = fetchedPOs;
                        setPurchaseOrders(fetchedPOs);
                        try { localStorage.setItem(poSyncTsKey, String(Date.now())); } catch {}
                    }
                } catch (fetchErr) {
                    console.warn('⚠️ syncPurchaseOrdersFromEstimate: Could not fetch live POs, using local state:', fetchErr);
                }
            }

            const job = jobs.find(j => j.id === estimate.jobId);
            const poIds = job?.purchaseOrderIds || [];
            
            // 1. Filter items that need ordering
            const activeItemsForPO = (estimate.lineItems || []).filter(li => {
                // Labor exclusion (do not exclude actual parts that happen to mention 'labour' in description)
                if (li.isLabor || li.type === 'labor' || (!li.partNumber && !li.partId && li.description?.toLowerCase().includes('labour'))) return false;
                
                // Stock exclusion: Respect explicit li.fromStock === false ("To Order"); only fall back to part catalog when undefined
                const part = (li.partId ? parts.find(p => p.id === li.partId) : undefined)
                    || (li.partNumber ? parts.find(p => p.partNumber === li.partNumber) : undefined);
                const isActuallyStock = li.fromStock === true || (li.fromStock === undefined && Boolean(part?.isStockItem && part.stockQuantity > 0));
                if (isActuallyStock) return false;

                // User requirement: Do not re-order items that are already received
                if ((li.receivedQuantity || 0) > 0) return false;

                // User requirement: Do not re-order if already linked to an active (Ordered/Received) PO
                if (li.purchaseOrderLineItemId) {
                    const linkedPO = livePurchaseOrders.find(po => po.lineItems?.some(poi => poi.id === li.purchaseOrderLineItemId));
                    if (linkedPO && linkedPO.status !== 'Draft' && linkedPO.status !== 'Cancelled') return false;
                }

                // Structure: Only package components or standalone items
                if (li.servicePackageId && !li.isPackageComponent) return false;

                return true;
            });

            console.log(`📊 Found ${activeItemsForPO.length} items candidate for PO.`);

            // 2. Map to keep track of POs we are using/creating in this sync session
            const sessionPOsBySupplier = new Map<string, T.PurchaseOrder>();
            let poChanged = false;

            // 3. Get existing PO pool ONLY if not forcing new
            const existingLinkedPOs = !options?.forceNew 
                ? livePurchaseOrders.filter(po => 
                    (po.jobId === estimate.jobId || poIds.includes(po.id)) && 
                    po.status === 'Draft'
                )
                : [];

            const entityId = estimate.entityId || job?.entityId;
            const entity = businessEntities.find(e => e.id === entityId);
            const entityShortCode = (entity?.shortCode || 'UNK').toUpperCase();
            const vehicle = vehicles.find(v => v.id === estimate.vehicleId);
            const existingPoIds = new Set(livePurchaseOrders.map(po => po.id));
            const livePoNumbers = livePurchaseOrders.map(po => {
                const numPart = po.id.match(/\d+$/);
                return numPart ? parseInt(numPart[0], 10) : 0;
            });
            let nextPoSeqNum = Math.max(1000, ...livePoNumbers);

            for (const li of activeItemsForPO) {
                const resolvedSupplierId = resolveSupplierId(li);
                const sIdKey = (resolvedSupplierId && resolvedSupplierId !== '') ? resolvedSupplierId : 'PENDING_SUPPLIER';
                
                // If we are forcing new POs and it was linked to a Draft PO (which we've filtered for above), 
                // clear it to ensure a fresh PO is created but only for those that need it
                if (options?.forceNew) li.purchaseOrderLineItemId = undefined;

                let targetPO: T.PurchaseOrder | null = null;

                // A. Check our session map first (to bundle items for same supplier together in one go)
                targetPO = sessionPOsBySupplier.get(sIdKey) || null;

                // B. If not in session map and not forcing new, look in existing POs
                if (!targetPO && !options?.forceNew) {
                    targetPO = existingLinkedPOs.find(po => {
                        const poSupId = po.supplierId || 'PENDING_SUPPLIER';
                        return poSupId === sIdKey;
                    }) || null;
                    
                    if (targetPO) sessionPOsBySupplier.set(sIdKey, targetPO);
                }

                if (targetPO) {
                    // C. Add or update line item in target PO
                    const poiIndex = (targetPO.lineItems || []).findIndex(poi => 
                        (li.purchaseOrderLineItemId && poi.id === li.purchaseOrderLineItemId) || 
                        poi.jobLineItemId === li.id
                    );

                    const newPoiData = {
                        id: li.purchaseOrderLineItemId || crypto.randomUUID(),
                        jobLineItemId: li.id,
                        description: li.description || '',
                        partNumber: li.partNumber || '',
                        quantity: li.quantity,
                        unitPrice: li.unitCost || 0,
                        receivedQuantity: li.receivedQuantity || 0,
                        taxCodeId: li.taxCodeId || ''
                    };

                    if (poiIndex !== -1) {
                        const existingPoi = targetPO.lineItems[poiIndex];
                        if (JSON.stringify(existingPoi) !== JSON.stringify(newPoiData)) {
                            targetPO.lineItems[poiIndex] = newPoiData;
                            poChanged = true;
                        }
                    } else {
                        if (!targetPO.lineItems) targetPO.lineItems = [];
                        targetPO.lineItems.push(newPoiData);
                        li.purchaseOrderLineItemId = newPoiData.id;
                        poChanged = true;
                    }
                    
                    if (targetPO.jobId !== estimate.jobId) {
                        targetPO.jobId = estimate.jobId;
                        poChanged = true;
                    }
                } else {
                    // D. Create New PO for this supplier (guarantee unique ID against live Firestore POs)
                    const entityPrefix = entityShortCode || 'BRK';
                    let newPOId = '';
                    do {
                        nextPoSeqNum += 1;
                        const finalNumStr = nextPoSeqNum >= 944000000 ? String(nextPoSeqNum) : `944${String(nextPoSeqNum).padStart(6, '0')}`;
                        newPOId = `${entityPrefix}${finalNumStr}`;
                    } while (existingPoIds.has(newPOId));
                    existingPoIds.add(newPOId);
                    
                    const newPoiId = crypto.randomUUID();
                    const newPO: T.PurchaseOrder = { 
                        id: newPOId, 
                        entityId: entityId, 
                        supplierId: sIdKey === 'PENDING_SUPPLIER' ? '' : sIdKey, 
                        vehicleRegistrationRef: vehicle?.registration || 'N/A', 
                        orderDate: formatDate(new Date()), 
                        status: 'Draft', 
                        jobId: estimate.jobId, 
                        createdByUserId: currentUser.id, 
                        lineItems: [{ 
                            id: newPoiId, 
                            jobLineItemId: li.id, 
                            description: li.description || '', 
                            partNumber: li.partNumber || '', 
                            quantity: li.quantity, 
                            unitPrice: li.unitCost || 0, 
                            receivedQuantity: li.receivedQuantity || 0, 
                            taxCodeId: li.taxCodeId || '' 
                        }] 
                    };
                    li.purchaseOrderLineItemId = newPoiId;
                    sessionPOsBySupplier.set(sIdKey, newPO);
                    poChanged = true;
                    console.log(`🆕 Created New Session PO: ${newPO.id} for supplier ${sIdKey}`);
                }
            }

            // 4. Save all session POs that were adjusted
            if (poChanged || sessionPOsBySupplier.size > 0) {
                const allActivePOIds = new Set(poIds);
                
                for (const po of sessionPOsBySupplier.values()) {
                    await handleSaveItem(setPurchaseOrders, po, 'brooks_purchaseOrders');
                    allActivePOIds.add(po.id);
                }

                // 5. Update Job & Estimate
                const currentJob = jobs.find(j => j.id === estimate.jobId);
                if (currentJob) {
                    const updatedJob = { ...currentJob, purchaseOrderIds: Array.from(allActivePOIds) };
                    await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
                }
                await handleSaveItem(setEstimates, estimate, 'brooks_estimates');
                console.log("✅ PO Sync Complete.");
            } else {
                console.log("ℹ️ No changes detected in PO synchronization.");
            }
        } catch (err) {
            console.error("❌ PO Sync Failed:", err);
            showError("An error occurred while synchronizing purchase orders.");
        } finally {
            syncingJobs.delete(estimate.jobId);
        }
    };

    const handleSaveEstimate = async (estimate: T.Estimate) => {
        const isNew = !estimates.some(e => e.id === estimate.id);
        
        if (estimate.jobId) {
            await syncPurchaseOrdersFromEstimate(estimate);
        }

        await handleSaveItem(setEstimates, estimate);
        
        if (estimate.status === 'Sent') await updateLinkedInquiryStatus(estimate.id, 'Waiting on Customer');
        
        if (isNew && estimate.linkedInquiryId) {
            const sourceInquiry = inquiries.find(i => i.id === estimate.linkedInquiryId);
            if (sourceInquiry) {
                await handleSaveItem(setInquiries, { 
                    ...sourceInquiry, 
                    linkedEstimateId: estimate.id,
                    status: 'Scheduled',
                    actionNotes: (sourceInquiry.actionNotes || '') + `\n[System]: Linked to newly created Estimate #${estimate.estimateNumber || estimate.id}.`
                });
            }
        }
        
        if (isNew && estimate.jobId && !estimate.linkedInquiryId) {
             const newInquiry: T.Inquiry = {
                id: crypto.randomUUID(),
                entityId: estimate.entityId,
                createdAt: new Date().toISOString(),
                fromName: `Workshop (${currentUser.name})`,
                fromContact: 'Internal',
                message: `Supplementary Estimate #${estimate.estimateNumber} created for Job #${estimate.jobId}.`,
                takenByUserId: currentUser.id,
                status: 'Inbox',
                linkedCustomerId: estimate.customerId,
                linkedVehicleId: estimate.vehicleId,
                linkedEstimateId: estimate.id,
                linkedJobId: estimate.jobId,
                actionNotes: 'Auto-generated from workshop.',
            };
            await handleSaveItem(setInquiries, newInquiry);
            
            setConfirmation({ 
                isOpen: true, 
                title: 'Sent to Inquiries', 
                message: `Estimate #${estimate.estimateNumber} sent for review.`, 
                type: 'success'
            });
        }
    };

    const handleSavePurchaseOrder = async (po: T.PurchaseOrder, updatedParts?: T.Part[], updatedEstimate?: T.Estimate) => {
        // 1. Save the PO
        await handleSaveItem(setPurchaseOrders, po);
    
        // 2. Refresh other locally changed records
        if (updatedParts && updatedParts.length > 0) {
            for (const part of updatedParts) {
                await handleSaveItem(setParts, part);
            }
        }
    
        if (updatedEstimate) {
            await handleSaveItem(setEstimates, updatedEstimate);
        }

        // 3. BIDIRECTIONAL: Sync the overall Job parts status
        if (po.jobId) {
            const job = jobs.find(j => j.id === po.jobId);
            if (job) {
                const estimate = updatedEstimate || estimates.find(e => e.id === job.estimateId);
                // We need the absolute latest PO list to calculate accurately
                const latestPOs = purchaseOrders.map(p => p.id === po.id ? po : p);
                if (!purchaseOrders.some(p => p.id === po.id)) latestPOs.push(po);

                const newPartsStatus = calculateJobPartsStatus(estimate || null, latestPOs);
                
                if (job.partsStatus !== newPartsStatus) {
                    const updatedJob = { ...job, partsStatus: newPartsStatus };
                    await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
                }
            }
        }
    };

    const handleApproveEstimate = async (estimate: T.Estimate, selectedOptionalItemIds: string[], notes?: string, scheduledDate?: string) => {
        // --- AUTO-CREATE CUSTOMER & VEHICLE FROM INQUIRY DATA ---
        // If the estimate is missing a customer or vehicle (e.g. created from an inquiry
        // where the customer hadn't been formally registered), create real records now
        // so data is permanently retained in the system.
        let resolvedCustomerId = estimate.customerId;
        let resolvedVehicleId = estimate.vehicleId;

        const linkedInquiry = estimate.linkedInquiryId
            ? inquiries.find(i => i.id === estimate.linkedInquiryId)
            : null;

        if (!resolvedCustomerId && linkedInquiry?.fromName) {
            const nameParts = (linkedInquiry.fromName || '').trim().split(/\s+/);
            const forename = nameParts[0] || 'Unknown';
            const surname = nameParts.slice(1).join(' ') || 'Customer';
            const newCustomer: T.Customer = {
                id: generateCustomerId(surname, customers),
                forename,
                surname,
                email: linkedInquiry.fromEmail || '',
                phone: linkedInquiry.fromPhone || '',
                mobile: linkedInquiry.fromPhone || '',
                addressLine1: linkedInquiry.addressLine1 || '',
                addressLine2: linkedInquiry.addressLine2 || '',
                city: linkedInquiry.city || '',
                county: linkedInquiry.county || '',
                postcode: linkedInquiry.postcode || '',
                category: 'Retail',
                isBusinessCustomer: false,
                createdDate: new Date().toISOString(),
                marketingConsent: false,
                serviceReminderConsent: false,
                declinedCommunication: false,
                communicationPreference: 'None',
            };
            await handleSaveItem(setCustomers, newCustomer, 'brooks_customers');
            resolvedCustomerId = newCustomer.id;
            // Also update the inquiry to link the new customer
            await handleSaveItem(setInquiries, { ...linkedInquiry, linkedCustomerId: newCustomer.id }, 'brooks_inquiries');
        }

        if (!resolvedVehicleId && (linkedInquiry?.vehicleRegistration || linkedInquiry?.linkedVehicleId)) {
            if (linkedInquiry?.linkedVehicleId) {
                resolvedVehicleId = linkedInquiry.linkedVehicleId;
                const existingVeh = vehicles.find(v => v.id === resolvedVehicleId);
                if (existingVeh) {
                    const updatedVeh: T.Vehicle = {
                        ...existingVeh,
                        make: existingVeh.make || linkedInquiry.vehicleMake || '',
                        model: existingVeh.model || linkedInquiry.vehicleModel || '',
                        year: existingVeh.year || (linkedInquiry.vehicleYear ? parseInt(linkedInquiry.vehicleYear) : undefined),
                        vin: existingVeh.vin || linkedInquiry.vehicleVin,
                        nextMotDate: existingVeh.nextMotDate || linkedInquiry.vehicleMotExpiry,
                        motExpiryDate: existingVeh.motExpiryDate || linkedInquiry.vehicleMotExpiry,
                        manufactureDate: existingVeh.manufactureDate || linkedInquiry.vehicleManufactureDate,
                    };
                    await handleSaveItem(setVehicles, updatedVeh, 'brooks_vehicles');
                }
            } else if (linkedInquiry?.vehicleRegistration) {
                const cleanReg = linkedInquiry.vehicleRegistration.toUpperCase().replace(/\s/g, '');
                const existingVehicle = vehicles.find(
                    v => v.registration?.toUpperCase().replace(/\s/g, '') === cleanReg
                );
                if (existingVehicle) {
                    resolvedVehicleId = existingVehicle.id;
                    const updatedVeh: T.Vehicle = {
                        ...existingVehicle,
                        make: existingVehicle.make || linkedInquiry.vehicleMake || '',
                        model: existingVehicle.model || linkedInquiry.vehicleModel || '',
                        year: existingVehicle.year || (linkedInquiry.vehicleYear ? parseInt(linkedInquiry.vehicleYear) : undefined),
                        vin: existingVehicle.vin || linkedInquiry.vehicleVin,
                        nextMotDate: existingVehicle.nextMotDate || linkedInquiry.vehicleMotExpiry,
                        motExpiryDate: existingVehicle.motExpiryDate || linkedInquiry.vehicleMotExpiry,
                        manufactureDate: existingVehicle.manufactureDate || linkedInquiry.vehicleManufactureDate,
                    };
                    await handleSaveItem(setVehicles, updatedVeh, 'brooks_vehicles');
                } else {
                    const yearNum = linkedInquiry.vehicleYear ? parseInt(linkedInquiry.vehicleYear) : undefined;
                    const newVehicle: T.Vehicle = {
                        id: crypto.randomUUID(),
                        registration: linkedInquiry.vehicleRegistration.toUpperCase().trim(),
                        make: formatTitleCase(linkedInquiry.vehicleMake || ''),
                        model: formatTitleCase(linkedInquiry.vehicleModel || ''),
                        year: yearNum,
                        vin: linkedInquiry.vehicleVin || undefined,
                        nextMotDate: linkedInquiry.vehicleMotExpiry || undefined,
                        motExpiryDate: linkedInquiry.vehicleMotExpiry || undefined,
                        manufactureDate: linkedInquiry.vehicleManufactureDate || undefined,
                        customerId: resolvedCustomerId || '',
                    };
                    await handleSaveItem(setVehicles, newVehicle, 'brooks_vehicles');
                    resolvedVehicleId = newVehicle.id;
                    // Also update the inquiry to link the new vehicle
                    await handleSaveItem(setInquiries, {
                        ...(linkedInquiry),
                        linkedVehicleId: newVehicle.id,
                        linkedCustomerId: resolvedCustomerId || linkedInquiry.linkedCustomerId,
                    }, 'brooks_inquiries');
                }
            }
        }

        // Apply any resolved IDs back onto the estimate before proceeding
        if (resolvedCustomerId !== estimate.customerId || resolvedVehicleId !== estimate.vehicleId) {
            estimate = { ...estimate, customerId: resolvedCustomerId, vehicleId: resolvedVehicleId };
        }

        // --- 1. Initialize local state to avoid redeclaration errors ---
        let allGeneratedPOIds: string[] = [];

        const explicitItemIds = new Set((estimate.lineItems || []).filter(li => !li.isOptional || selectedOptionalItemIds.includes(li.id)).map(i => i.id));
        const allIncludedIds = new Set(explicitItemIds);
        (estimate.lineItems || []).forEach(item => {
            if (item.isPackageComponent && item.servicePackageId) {
                const header = (estimate.lineItems || []).find(h => h.servicePackageId === item.servicePackageId && !h.isPackageComponent);
                if (header && explicitItemIds.has(header.id)) allIncludedIds.add(item.id);
            }
        });
        const activeLineItems = (estimate.lineItems || []).filter(li => allIncludedIds.has(li.id));
        const approvedLineItems = activeLineItems.map(li => ({ ...li, isOptional: false }));
        
        let updatedEstimate: T.Estimate = { 
            ...estimate, 
            lineItems: approvedLineItems, 
            status: 'Approved', 
            notes: notes ? `${estimate.notes || ''}\n${notes}` : estimate.notes 
        };
        // Unified PO creation helper for this hook
        const createPOs = async (targetJobId: string, entityShortCode: string, itemsForPO: T.EstimateLineItem[], options?: { forceNew?: boolean }) => {
            const partItems = itemsForPO.filter(li => 
                !li.fromStock &&
                !li.isLabor && 
                li.type !== 'labor' &&
                !li.description?.toLowerCase().includes('labour') &&
                (!li.servicePackageId || li.isPackageComponent === true)
            );
            const poIds: string[] = [];
            if (partItems.length > 0) {
                const partsBySupplier: Record<string, T.EstimateLineItem[]> = {};
                partItems.forEach(item => {
                    const resolvedSupplierId = resolveSupplierId(item);
                    const sId = resolvedSupplierId || 'PENDING_SUPPLIER';
                    if (!partsBySupplier[sId]) partsBySupplier[sId] = [];
                    partsBySupplier[sId].push(item);
                });

                for (const [supplierId, items] of Object.entries(partsBySupplier)) {
                    const newPOId = await generateSequenceId('944', entityShortCode);
                    const vehicle = vehicles.find(v => v.id === estimate.vehicleId);
                    const newPO: T.PurchaseOrder = {
                        id: newPOId, 
                        entityId: estimate.entityId, 
                        supplierId: supplierId === 'PENDING_SUPPLIER' ? '' : supplierId, 
                        vehicleRegistrationRef: vehicle?.registration || 'N/A',
                        orderDate: formatDate(new Date()), 
                        status: 'Draft', 
                        jobId: targetJobId,
                        createdByUserId: currentUser.id,
                        lineItems: items.map(item => ({ 
                            id: crypto.randomUUID(), 
                            partNumber: item.partNumber || '', 
                            description: item.description || '', 
                            quantity: item.quantity, 
                            receivedQuantity: 0, 
                            unitPrice: item.unitCost || 0, 
                            taxCodeId: item.taxCodeId || '',
                            jobLineItemId: item.id
                        }))
                    };
                    await handleSaveItem(setPurchaseOrders, newPO, 'brooks_purchaseOrders');
                    poIds.push(newPOId);
                }
            }
            return poIds;
        };

        if (estimate.jobId && !scheduledDate) {
            const existingJob = jobs.find(j => j.id === estimate.jobId);
            if (existingJob) {
                const entity = businessEntities.find(e => e.id === existingJob.entityId);
                allGeneratedPOIds = await createPOs(existingJob.id, entity?.shortCode || 'UNK', approvedLineItems);
                
                let jobToSave: T.Job | null = null;
                setJobs(prevJobs => {
                    const jobIndex = prevJobs.findIndex(j => j.id === existingJob.id);
                    if (jobIndex === -1) return prevJobs;
        
                    const job = prevJobs[jobIndex];
                    
                    const currentPOIds = new Set(job.purchaseOrderIds || []);
                    allGeneratedPOIds.forEach(id => currentPOIds.add(id));
                    const uniquePurchaseOrderIds = Array.from(currentPOIds);
                    
                    const existingLineItemIds = new Set((job.lineItems || []).map(li => li.id));
                    const newItemsFromEstimate = approvedLineItems.filter(item => !existingLineItemIds.has(item.id));
                    const updatedLineItems = [...(job.lineItems || []), ...newItemsFromEstimate];
                    
                    const newPartsStatus = (uniquePurchaseOrderIds.length > 0 && job.partsStatus !== 'Fully Received') ? 'Awaiting Order' : job.partsStatus;
        
                    const updatedJob: T.Job = {
                        ...job,
                        purchaseOrderIds: uniquePurchaseOrderIds,
                        partsStatus: newPartsStatus,
                        lineItems: updatedLineItems,
                    };
                    jobToSave = updatedJob;
                    
                    const newJobs = [...prevJobs];
                    newJobs[jobIndex] = updatedJob;
                    return newJobs;
                });
        
                if (jobToSave) {
                    await saveDocument('brooks_jobs', jobToSave);
                }
        
                const existingInquiry = inquiries.find(i => i.linkedEstimateId === estimate.id);
                if (existingInquiry) {
                    const updatedInquiry = {
                        ...existingInquiry,
                        status: 'Our Action' as const,
                        linkedPurchaseOrderIds: [...(existingInquiry.linkedPurchaseOrderIds || []), ...allGeneratedPOIds],
                        actionNotes: (existingInquiry.actionNotes || '') + '\n[System]: Approved and POs generated.',
                    };
                    await handleSaveItem(setInquiries, updatedInquiry, 'brooks_inquiries');
                }
                setConfirmation({ isOpen: true, title: 'Estimate Approved', message: `Supplementary work added to Job #${existingJob.id}.`, type: 'success' });
            }
        } else if (scheduledDate) {
            const isMotOnly = approvedLineItems.every(li => li.description === 'MOT');
            const includesMot = approvedLineItems.some(li => li.description === 'MOT');
            const entity = businessEntities.find(e => e.id === estimate.entityId);
            const entityShortCode = entity?.shortCode || 'UNK';
            const vehicle = vehicles.find(v => v.id === estimate.vehicleId);

            if (isMotOnly) {
                const newJobId = await generateSequenceId('992', entityShortCode);
                const newJob: T.Job = { 
                    id: newJobId, 
                    entityId: estimate.entityId, 
                    vehicleId: estimate.vehicleId, 
                    customerId: estimate.customerId, 
                    description: 'MOT', 
                    estimatedHours: 1, 
                    scheduledDate: scheduledDate, 
                    status: 'Unallocated', 
                    createdAt: new Date().toISOString(), 
                    createdByUserId: currentUser.id, 
                    segments: [{ id: crypto.randomUUID(), description: 'MOT', segmentId: crypto.randomUUID(), date: scheduledDate, duration: 1, status: 'Unallocated', allocatedLift: 'MOT', scheduledStartSegment: null, engineerId: null }], 
                    estimateId: estimate.id, 
                    notes: `MOT Only job created from Estimate #${estimate.estimateNumber}`,
                    vehicleStatus: 'Awaiting Arrival', 
                    partsStatus: 'Not Required',
                    isStandalone: true,
                    vehicleRegistration: vehicle?.registration || '',
                    jobType: 'MOT',
                    lineItems: approvedLineItems,
                };
                await handleSaveItem(setJobs, newJob, 'brooks_jobs');
                updatedEstimate = { ...updatedEstimate, status: 'Converted to Job', jobId: newJob.id };
                setConfirmation({ isOpen: true, title: 'MOT Job Created', message: `Job #${newJob.id} for MOT created and assigned to MOT Lift.`, type: 'success' });

            } else if (includesMot) {
                const motJobId = await generateSequenceId('992', entityShortCode);
                const mainJobId = await generateSequenceId('992', entityShortCode);

                const otherLineItems = approvedLineItems.filter(li => li.description !== 'MOT');
                const otherLaborHours = otherLineItems.filter(li => li.isLabor).reduce((acc, i) => acc + i.quantity, 0);

                const motJob: T.Job = {
                    id: motJobId,
                    entityId: estimate.entityId,
                    vehicleId: estimate.vehicleId,
                    customerId: estimate.customerId,
                    description: 'MOT',
                    estimatedHours: 1,
                    scheduledDate: scheduledDate,
                    status: 'Unallocated',
                    createdAt: new Date().toISOString(),
                    createdByUserId: currentUser.id,
                    segments: [{ id: crypto.randomUUID(), description: 'MOT', segmentId: crypto.randomUUID(), date: scheduledDate, duration: 1, status: 'Unallocated', allocatedLift: 'MOT', scheduledStartSegment: null, engineerId: null }],
                    estimateId: estimate.id,
                    notes: `Associated with Job #${mainJobId}`,
                    vehicleStatus: 'Awaiting Arrival',
                    partsStatus: 'Not Required',
                    isStandalone: false,
                    associatedJobId: mainJobId,
                    vehicleRegistration: vehicle?.registration || '',
                    jobType: 'MOT',
                    lineItems: approvedLineItems.filter(li => li.description === 'MOT'),
                };
                await handleSaveItem(setJobs, motJob, 'brooks_jobs');

                // Update PO Tracker
                allGeneratedPOIds = await createPOs(mainJobId, entityShortCode, otherLineItems);
                
                const mainJob: T.Job = {
                    id: mainJobId,
                    entityId: estimate.entityId,
                    vehicleId: estimate.vehicleId,
                    customerId: estimate.customerId,
                    description: `Est #${estimate.estimateNumber}`,
                    estimatedHours: Math.max(1, otherLaborHours),
                    scheduledDate: scheduledDate,
                    status: 'Unallocated',
                    createdAt: new Date().toISOString(),
                    createdByUserId: currentUser.id,
                    segments: [],
                    estimateId: estimate.id,
                    notes: `MOT booked separately as Job #${motJobId}.\n${notes || estimate.notes || ''}`,
                    vehicleStatus: 'Awaiting Arrival',
                    partsStatus: allGeneratedPOIds.length > 0 ? 'Awaiting Order' : 'Not Required',
                    purchaseOrderIds: allGeneratedPOIds,
                    associatedJobId: motJobId,
                    vehicleRegistration: vehicle?.registration || '',
                    jobType: 'Standard',
                    lineItems: otherLineItems,
                };
                mainJob.segments = splitJobIntoSegments(mainJob);
                await handleSaveItem(setJobs, mainJob, 'brooks_jobs');

                updatedEstimate = { ...updatedEstimate, status: 'Converted to Job', jobId: mainJob.id };
                setConfirmation({ isOpen: true, title: 'Jobs Created', message: `Main Job #${mainJobId} and MOT Job #${motJobId} created.`, type: 'success' });

            } else { 
                const newJobId = await generateSequenceId('992', entityShortCode);
                // Update PO Tracker
                allGeneratedPOIds = await createPOs(newJobId, entityShortCode, approvedLineItems);
                
                const laborItems = approvedLineItems.filter(li => li.isLabor);
                const totalHours = laborItems.reduce((acc, i) => acc + i.quantity, 0);
                const newJob: T.Job = { 
                    id: newJobId, 
                    entityId: estimate.entityId, 
                    vehicleId: estimate.vehicleId, 
                    customerId: estimate.customerId, 
                    description: `Est #${estimate.estimateNumber}`, 
                    estimatedHours: Math.max(1, totalHours), 
                    scheduledDate: scheduledDate, 
                    status: 'Unallocated', 
                    createdAt: new Date().toISOString(), 
                    createdByUserId: currentUser.id, 
                    segments: [], 
                    estimateId: estimate.id, 
                    notes: notes || estimate.notes, 
                    vehicleStatus: 'Awaiting Arrival', 
                    partsStatus: allGeneratedPOIds.length > 0 ? 'Awaiting Order' : 'Not Required', 
                    purchaseOrderIds: allGeneratedPOIds,                    
                    vehicleRegistration: vehicle?.registration || '',
                    jobType: 'Standard',
                    lineItems: approvedLineItems,
                };
                newJob.segments = splitJobIntoSegments(newJob);
                await handleSaveItem(setJobs, newJob, 'brooks_jobs');
                updatedEstimate = { ...updatedEstimate, status: 'Converted to Job', jobId: newJob.id };
                setConfirmation({ isOpen: true, title: 'Job Created', message: `Job #${newJob.id} created.`, type: 'success' });
            }
             
             const existingInquiry = inquiries.find(i => i.linkedEstimateId === estimate.id);
             if (existingInquiry) {
                  await handleSaveItem(setInquiries, { 
                      ...existingInquiry, 
                      status: 'Scheduled' as const, 
                      linkedJobId: updatedEstimate.jobId,
                      linkedPurchaseOrderIds: [...(existingInquiry.linkedPurchaseOrderIds || []), ...allGeneratedPOIds]
                  }, 'brooks_inquiries');
             }
        } else if (!estimate.jobId && !scheduledDate) {
             const existingInquiry = inquiries.find(i => i.linkedEstimateId === estimate.id);
             if (existingInquiry && existingInquiry.status !== 'Our Action') {
                  await handleSaveItem(setInquiries, { 
                      ...existingInquiry, 
                      status: 'Our Action' as const, 
                      actionNotes: (existingInquiry.actionNotes || '') + '\n[System]: Estimate Approved.',
                  }, 'brooks_inquiries');
             }
        }
        await handleSaveItem(setEstimates, updatedEstimate, 'brooks_estimates');
    };

    const handleMergeEstimateToJob = async (estimate: T.Estimate, jobId: string) => {
        const job = jobs.find(j => j.id === jobId);
        if (!job) return;
    
        const approvedItems = (estimate.lineItems || []).filter(li => !li.isOptional);
        const additionalLaborHours = approvedItems.filter(li => li.isLabor).reduce((sum, i) => sum + i.quantity, 0);
    
        const inquiry = inquiries.find(i => i.linkedEstimateId === estimate.id);
        const linkedPOIds = inquiry?.linkedPurchaseOrderIds || [];
    
        let newSegments = [...(job.segments || [])];
        if (additionalLaborHours > 0) {
            let remainingToAdd = additionalLaborHours;
            while (remainingToAdd > 0) {
                const chunkDuration = Math.min(remainingToAdd, 8);
                newSegments.push({
                    id: crypto.randomUUID(),
                    description: 'Supplementary Work',
                    segmentId: crypto.randomUUID(),
                    date: null, 
                    duration: chunkDuration,
                    status: 'Unallocated',
                    allocatedLift: null,
                    scheduledStartSegment: null,
                    engineerId: null
                });
                remainingToAdd -= chunkDuration;
            }
        }
    
        const combinedPurchaseOrderIds = [...(job.purchaseOrderIds || []), ...linkedPOIds];
        const uniquePurchaseOrderIds = [...new Set(combinedPurchaseOrderIds)];
    
        const existingLineItemIds = new Set((job.lineItems || []).map(li => li.id));
        const newItemsFromEstimate = approvedItems.filter(item => !existingLineItemIds.has(item.id));

        const updatedJob: T.Job = {
            ...job,
            estimatedHours: (job.estimatedHours || 0) + additionalLaborHours,
            purchaseOrderIds: uniquePurchaseOrderIds,
            lineItems: [...(job.lineItems || []), ...newItemsFromEstimate],
            partsStatus: (uniquePurchaseOrderIds.length > 0) ? job.partsStatus : 'Not Required',
            notes: (job.notes || '') + `\n\n--- Supplementary (Est #${estimate.estimateNumber}) ---\n` + (estimate.notes || ''),
            segments: newSegments,
            status: calculateJobStatus(newSegments)
        };
        
        await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
        await handleSaveItem(setEstimates, { ...estimate, status: 'Closed' } as T.Estimate, 'brooks_estimates');
        
        if (inquiry) {
            await handleSaveItem(setInquiries, { ...inquiry, status: inquiry.status === 'Scheduled' ? 'Scheduled' : 'Approved' } as T.Inquiry, 'brooks_inquiries');
        }

        setConfirmation({ isOpen: true, title: 'Work Merged', message: `Added to Job #${job.id}.`, type: 'success' });
    };

    const handleUpdateSegmentStatus = async (jobId: string, segmentId: string, newStatus: T.JobSegment['status'], extraUpdates: Partial<T.JobSegment> = {}) => {
        const job = jobs.find(j => j.id === jobId || String(j.id) === String(jobId));
        if (job) {
            const currentSegments = Array.isArray(job.segments) ? job.segments : [];
            const newSegments = currentSegments.map(s => 
                (s.segmentId === segmentId || s.id === segmentId || (!segmentId && currentSegments.length === 1))
                    ? { ...s, status: newStatus, ...extraUpdates } 
                    : s
            );
            const newStatusCalculated = calculateJobStatus(newSegments);
            const hasRemainingPaused = newSegments.some(s => s.status === 'Paused');
            const updatedJob = {
                ...job,
                segments: newSegments,
                status: newStatusCalculated,
                ...(newStatus === 'Paused'
                    ? {
                        pauseReason: extraUpdates.pauseReason ?? job.pauseReason,
                        pausedAt: extraUpdates.pausedAt ?? new Date().toISOString(),
                    }
                    : !hasRemainingPaused
                        ? { pauseReason: undefined, pausedAt: undefined }
                        : {}),
            } as T.Job;
            await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
            return updatedJob;
        }
    };


    const handleQcApprove = async (jobId: string) => {
        const job = jobs.find(j => j.id === jobId || String(j.id) === String(jobId));
        if (!job) return;

        const currentSegments = Array.isArray(job.segments) ? job.segments : [];
        const newSegments = currentSegments.map(s => 
            s.status === 'Engineer Complete' 
                ? { ...s, status: 'QC Complete' as const, engineerCompletedAt: new Date().toISOString(), qcCompletedByUserId: currentUser.id } 
                : s
        );

        const newStatus = calculateJobStatus(newSegments);
        const updatedJob = { ...job, segments: newSegments, status: newStatus } as T.Job;
        await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');

        if (job.associatedJobId) {
            const associatedMOT = jobs.find(j => (j.id === job.associatedJobId || String(j.id) === String(job.associatedJobId)) && j.jobType === 'MOT');
            if (associatedMOT) {
                await handleSaveItem(setJobs, { ...associatedMOT, status: 'Closed' } as T.Job, 'brooks_jobs');
            }
        }
    };

    const handleReassignEngineer = async (jobId: string, segmentId: string, newEngineerId: string) => {
        const job = jobs.find(j => j.id === jobId || String(j.id) === String(jobId));
        if (job) {
            const currentSegments = Array.isArray(job.segments) ? job.segments : [];
            const newSegments = currentSegments.map(s => 
                (s.segmentId === segmentId || s.id === segmentId || (!segmentId && currentSegments.length === 1))
                    ? { ...s, engineerId: newEngineerId } 
                    : s
            );
            await handleSaveItem(setJobs, { ...job, segments: newSegments } as T.Job, 'brooks_jobs');

            if (job.associatedJobId) {
                const associatedMOT = jobs.find(j => (j.id === job.associatedJobId || String(j.id) === String(job.associatedJobId)) && j.jobType === 'MOT');
                if (associatedMOT && (associatedMOT.segments || []).every(s => !s.engineerId)) {
                    const newMotSegments = (associatedMOT.segments || []).map(s => ({ ...s, engineerId: newEngineerId }));
                    await handleSaveItem(setJobs, { ...associatedMOT, segments: newMotSegments } as T.Job, 'brooks_jobs');
                }
            }
        }
    };

    const handleUnscheduleSegment = async (jobId: string, segmentId: string) => {
        const job = jobs.find(j => j.id === jobId || String(j.id) === String(jobId));
        if (job) {
            const currentSegments = Array.isArray(job.segments) ? job.segments : [];
            const newSegments = currentSegments.map(s => 
                (s.segmentId === segmentId || s.id === segmentId || (!segmentId && currentSegments.length === 1))
                    ? { ...s, status: 'Unallocated' as const, allocatedLift: null, scheduledStartSegment: null, engineerId: null } 
                    : s
            );
            await handleSaveItem(setJobs, { ...job, segments: newSegments, status: calculateJobStatus(newSegments) } as T.Job, 'brooks_jobs');
        }
    };

    const handleSendOffsite = async (jobId: string, segmentId: string) => {
        const job = jobs.find(j => j.id === jobId || String(j.id) === String(jobId));
        if (job) {
            const currentSegments = Array.isArray(job.segments) ? job.segments : [];
            const newSegments = currentSegments.map(s => 
                (s.segmentId === segmentId || s.id === segmentId || (!segmentId && currentSegments.length === 1)) ? { 
                ...s, 
                status: 'Unallocated' as const, 
                allocatedLift: null, 
                scheduledStartSegment: null, 
                engineerId: null 
            } : s);
            
            const updatedJob: T.Job = { 
                ...job, 
                segments: newSegments, 
                status: calculateJobStatus(newSegments),
                vehicleStatus: 'Off-Site (Partner)',
                offsiteDateLeft: job.offsiteDateLeft || new Date().toISOString().split('T')[0],
                notes: (job.notes || '') + `\n\n[System]: Vehicle sent Off-Site for third-party work on ${new Date().toLocaleDateString('en-GB')}.`
            };
            
            await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
            showSuccess(`Job #${jobId} moved to Off-Site status.`);
        }
    };

    const handlePassToSales = async (jobId: string) => {
        const job = jobs.find(j => j.id === jobId);
        if (!job) return;

        const vehicle = vehicles.find(v => v.id === job.vehicleId);
        const matchingSales = data.saleVehicles.filter(sv => 
            sv.vehicleId === job.vehicleId || 
            (vehicle?.registration && sv.registration === vehicle.registration)
        );

        if (matchingSales.length === 1) {
            const saleVehicle = matchingSales[0];
            const updatedJob = { 
                ...job, 
                saleVehicleId: saleVehicle.id, 
                isSalesPrep: true,
                notes: (job.notes || '') + `\n\n[System]: Job passed to Sales and linked to Stock #${saleVehicle.stockNumber || saleVehicle.id}.`
            };
            await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
            showSuccess(`Job linked to Sales Stock #${saleVehicle.stockNumber || saleVehicle.id}`);
        } else {
            const updatedJob = { 
                ...job, 
                isSalesPrep: true,
                notes: (job.notes || '') + `\n\n[System]: Job flagged as Sales Prep / Warranty.`
            };
            await handleSaveItem(setJobs, updatedJob, 'brooks_jobs');
            showSuccess(`Job flagged for Sales Prep`);
        }
    };

    return {
        handleSaveItem,
        handleDeleteJob,
        handleDeletePurchaseOrder,
        handleSaveEstimate,
        handleSavePurchaseOrder,
        handleApproveEstimate,
        handleMergeEstimateToJob,
        handleUpdateSegmentStatus,
        handleQcApprove,
        handleReassignEngineer,
        handleUnscheduleSegment,
        handleSendOffsite,
        handlePassToSales,
        updateLinkedInquiryStatus,
        syncPurchaseOrdersFromEstimate
    };
};