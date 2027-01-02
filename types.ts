import { Timestamp } from 'firebase/firestore';

/**
 * CORE SYSTEM TYPES
 */
export type ViewType = string;
export type AppEnvironment = 'development' | 'production' | 'staging' | 'uat';
export type UserRole = 'Super Admin' | 'admin' | 'user' | 'Admin' | 'Engineer' | 'Dispatcher' | 'Director' | 'Sales' | 'Garage Concierge';

/** 
 * MOT & VEHICLE HISTORY TYPES 
 * Mapped from UKVD MotHistoryDetails (Normalized to camelCase for TS conventions)
 */
export interface MotAnnotation {
    type: 'FAIL' | 'ADVISORY' | 'MINOR' | 'MAJOR' | 'DANGEROUS' | 'PRS' | 'USER ENTERED';
    text: string;
    isDangerous: boolean;
}

export interface MotExtension {
    hasExtensionPeriod: boolean;
    extensionPeriodReason?: string;
    extensionPeriodAdditionalDays?: number;
    extensionPeriodOriginalDueDate?: string;
}

export interface MotTest {
    testDate: string;
    testPassed: boolean;
    expiryDate?: string | null;
    odometerReading?: string;
    odometerUnit?: string;
    odometerResultType?: string;
    testNumber?: string;
    daysSinceLastTest?: number | null;
    daysSinceLastPass?: number | null;
    daysOutOfMot?: number | null;
    isRetest: boolean;
    extensionInformation?: MotExtension | null;
    annotationList: MotAnnotation[];
}

/**
 * USER, ROLE & PERMISSION TYPES
 */
export interface ManagedDataPermissions {
    isSuperAdmin: boolean;
    canSeeDirectorsDashboard?: boolean;
    canManageMobileApp?: boolean;
    canManageCustomers?: boolean;
    canManageVehicles?: boolean;
    canManageInspectionDiagrams?: boolean;
    canManageInspectionTemplates?: boolean;
    canManageStaff?: boolean;
    canManageRoles?: boolean;
    canManageEntities?: boolean;
    canManageLifts?: boolean;
    canManageBatteryChargers?: boolean;
    canManageSuppliers?: boolean;
    canManageParts?: boolean;
    canManageServicePackages?: boolean;
    canManageNominalCodes?: boolean;
    canManageTaxCodes?: boolean;
    canManageDiscountCodes?: boolean;
    canManageBackups?: boolean;
    canManageStorageLocations?: boolean;
    canEditSuppliers?: boolean;
    canDeleteSuppliers?: boolean;
    canViewFinancials?: boolean;
    canManageInventory?: boolean;
    canPerformBulkActions?: boolean;
}

export interface User {
    id: string;
    email: string;
    role: UserRole;
    name?: string;
    allowedViews?: ViewType[];
    engineerId?: string;
    preferredEntityId?: string;
    status?: 'pending' | 'active' | 'disabled';
    holidayApproverId?: string;
    holidayEntitlement?: number;
    backupEmail?: string;
    hourlyRate?: number;
    transferredToEntityId?: string | null;
    isSuperAdmin?: boolean;
    isMotTester?: boolean;
    motTesterId?: string;
}

export interface Role {
    id: string;
    name?: string;
    baseRole?: 'Admin' | 'Dispatcher' | 'Engineer' | 'Sales' | 'Garage Concierge';
    defaultAllowedViews?: ViewType[];
    managedDataPermissions?: ManagedDataPermissions;
    description?: string;
}

/**
 * CUSTOMER & CONTACT TYPES
 */
export interface Customer {
    id: string;
    forename: string;
    surname: string;
    title?: string;
    companyName?: string;
    companyname?: string;
    email?: string;
    phone?: string;
    mobile?: string;
    address?: string;
    addressLine1?: string;
    addressLine2?: string;
    addressline1?: string;
    addressline2?: string;
    city?: string;
    county?: string;
    postcode?: string;
    notes?: string;
    category?: 'Retail' | 'Trade';
    isBusinessCustomer?: boolean;
    isCashCustomer?: boolean;
    marketingConsent?: boolean;
    serviceReminderConsent?: boolean;
    declinedCommunication?: boolean;
    communicationPreference?: 'Email' | 'SMS' | 'WhatsApp' | 'Phone' | 'None';
    autoSendReminders?: boolean;
    searchField?: string;
    createdDate?: string;
    isArchived?: boolean;
    archivedAt?: string;
    archivedReason?: string;
}

/**
 * VEHICLE & INSPECTION TYPES
 */
export interface PreviousRegistration {
    registration: string;
    changedAt: string; 
    changedByUserId: string;
}

export interface CheckInPhoto {
    id: string;
    dataUrl?: string;
    notes?: string;
    type?: 'photo' | 'video';
    status?: ChecklistItemStatus;
}

export interface VehicleDamagePoint {
    id: string;
    x: number;
    y: number;
    notes?: string;
}

export interface VehicleImage {
    id: string;
    uploadedAt: string; 
    isPrimaryDiagram?: boolean;
    dataUrl?: string;
}

export type DamagePoint = VehicleDamagePoint;

export interface InspectionDiagram {
    id: string;
    make: string;
    model: string;
    imageId: string;
}

export interface TyreData {
    outer?: number;
    middle?: number;
    inner?: number;
    pressure?: number;
    indicator: ChecklistItemStatus;
    comments?: string;
}

export type TyreLocation = 'frontLeft' | 'frontRight' | 'rearLeft' | 'rearRight' | 'spare';

export type TyreCheckData = {
    [key in TyreLocation]?: TyreData;
};
export interface Job {
    id: string;
    jobNumber?: string;
    entityId?: string;
    vehicleId?: string;
    customerId?: string;
    description: string;
    // Added 'Cancelled' to this union to allow the comparison in your Modal
    status: 'Booked In' | 'In Progress' | 'Awaiting Parts' | 'Complete' | 'Invoiced' | 'Closed' | 'Allocated' | 'Unallocated' | 'Pending QC' | 'Archived' | 'Cancelled' | 'Paused';
    createdAt?: string; 
    completedAt?: string; 
    scheduledDate?: string;
    notes?: string;
    segments?: JobSegment[];
    vehicleStatus?: string;
    invoiceId?: string;
    estimatedHours?: number;
    partsStatus?: string;
    purchaseOrderIds?: string[];
    technicianObservations?: string[];
    estimateId?: string;
    inspectionTemplateId?: string;
    keyNumber?: string | number;
    damagePoints?: VehicleDamagePoint[];
    tyreCheck?: TyreCheckData;
    inspectionChecklist?: ChecklistSection[];
    mileage?: number;
    hasNewReply?: boolean;
    createdByUserId?: string;
    lineItems?: EstimateLineItem[];
    associatedJobId?: string;
    isStandalone?: boolean;
    vehicleRegistration?: string;
    jobType?: 'MOT' | 'Standard';
    collectedBy?: string;
    storageLocationId?: string;
    depositAmount?: number;
    depositMethod?: string;
    pauseReason?: string;
    pausedAt?: string;
    offsiteLocation?: string;
    offsiteDateLeft?: string;
    offsiteExpectedReturn?: string;
    checkInPhotos?: CheckInPhoto[];
    saleVehicleId?: string;
    isSalesPrep?: boolean;
    tyreDepths?: any;
    inspectionFindings?: InspectionFinding[];
    
    // Finite Capacity Scheduling (FCS) Engine Fields
    fcsState?: 'ACTIVE' | 'STALLED' | 'QUEUED' | 'SUGGESTED';
    materialsStatus?: 'Not Ordered' | 'Ordered' | 'Delivered';
    isMovable?: boolean; // If false, locks physical ramp space continuously when stalled
    priority?: number; // 1 (Highest/Urgent) to 5 (Lowest)
    remainingHours?: number; // Estimated labour hours (H) left to work
    rampLockId?: string; // Assigned physical ramp locking space
    expectedDeliveryDate?: string; // Optional expected delivery date for purchases/parts (YYYY-MM-DD)
}

export type FCSState = 'ACTIVE' | 'STALLED' | 'QUEUED' | 'SUGGESTED';
export type MaterialsStatus = 'Not Ordered' | 'Ordered' | 'Delivered';

export interface FCSGanttBlock {
    id: string;
    jobId: string;
    segmentId?: string;
    resourceType: 'ramp' | 'engineer';
    resourceId: string; // Ramp ID or Engineer ID
    resourceName: string;
    engineerId?: string; // Assigned engineer ID
    engineerName?: string; // Assigned engineer display name
    title: string;
    vehicleRegistration?: string;
    fcsState: FCSState;
    startDate: string; // YYYY-MM-DD
    startTime: string; // HH:mm
    endDate: string; // YYYY-MM-DD
    endTime: string; // HH:mm
    startPercent: number; // 0 to 100 within current view window
    durationPercent: number; // width %
    hours: number;
    isDeadWeight?: boolean; // If STALLED on a ramp
    isSimulated?: boolean; // If from +1 engineer simulation
    isSuggested?: boolean; // If from suggested work allocation for unallocated jobs
    isEstimateSimulation?: boolean; // If simulated from estimate pipeline
    estimateId?: string; // Original estimate ID if simulated
    isScheduledUnallocated?: boolean; // If unallocated job with scheduled date placed on Gantt
    linkedBlockId?: string; // Links Ramp block to Engineer block
}

export interface FCSDependencyLink {
    id: string;
    jobId: string;
    rampBlockId: string;
    engineerBlockId: string;
    engineerId?: string;
    fcsState: FCSState;
}

export interface FCSSimulationMetrics {
    totalBacklogHours: number;
    totalBacklogDays: number;
    earliestBacklogClearDate: string;
    stalledDeadWeightRampHours: number;
    activeWrenchHours: number;
    engineerUtilizationPercent: number;
    rampUtilizationPercent: number;
    simulatedHoursSaved?: number;
    simulatedDaysSaved?: number;
}
export type VehicleStatus = 'On Site' | 'Off-Site (Partner)' | 'Awaiting Arrival' | 'Awaiting Collection' | 'Collected' | 'Cancelled';

export interface Vehicle {
    id: string;
    registration: string;
    make: string;
    model: string;
    type?: string;
    year?: number;
    vin?: string;
    colour?: string;
    fuelType?: string;
    engineNumber?: string;
    cc?: number;
    engineCapacityCc?: number;
    transmissionType?: 'Manual' | 'Automatic' | 'Other';
    mileage?: number;
    nextMotDate?: string; 
    motExpiryDate?: string; 
    taxDueDate?: string;
    taxStatus?: string;
    nextServiceDate?: string; 
    winterCheckDate?: string; 
    fleetNumber?: string;
    manufactureDate?: string; 
    covid19MotExemption?: boolean;
    wheelbaseType?: string;
    customerId: string;
    customer?: Customer; 
    notes?: string;
    images?: VehicleImage[];
    previousRegistrations?: PreviousRegistration[];
    inspectionDiagramId?: string;
    searchField?: string;
    
    // RELATIONAL DATA FOR SIDEBAR/TABS
    motHistory?: MotTest[];
    jobs?: Job[];
    estimates?: Estimate[];
    invoices?: Invoice[];
}

/**
 * WORKSHOP & JOB TYPES
 */
export interface SegmentAssist {
    id: string;
    engineerId: string;
    percentage: number; // Nominated % of time, e.g. 25 for 25%
    allocatedHours?: number;
    actualHours?: number;
    notes?: string;
    addedAt?: string;
}

export interface JobSegment {
    id?: string;
    description?: string;
    status: 'Unallocated' | 'Allocated' | 'In Progress' | 'Engineer Complete' | 'QC Complete' | 'Paused' | 'Cancelled';
    engineerId?: string;
    date?: string;
    segmentId?: string;
    allocatedLift?: string;
    scheduledStartSegment?: number;
    duration?: number;
    allocatedHours?: number;
    actualHours?: number;
    assists?: SegmentAssist[];
    engineerCompletedAt?: string;
    pauseReason?: string;
    pausedAt?: string;
    offsiteLocation?: string;
    offsiteDateLeft?: string;
    offsiteExpectedReturn?: string;
}

export interface Lift { 
    id: string; 
    name: string;
    color?: string;
    entityId: string;
    type?: string;
    description?: string;
}

export interface Purchase {
    id: string;
    entityId: string;
    name: string;
    purchasePrice: number;
    markupPercent?: number;
    jobId?: string | null;
    invoiceId?: string | null;
    supplierId: string;
    supplierReference?: string;
    purchaseDate: string;
    taxCodeId?: string;
    nominalCodeId?: string;
}

export type DiscountType = 'Percentage' | 'Fixed' | 'percentage' | 'fixed';
export type DiscountApplicability = 'All' | 'Labor' | 'Parts' | 'Packages';

export interface DiscountCode {
    id: string;
    code: string;
    discountType: DiscountType;
    type?: 'Percentage' | 'Fixed';
    value: number;
    expiryDate?: string;
    isActive: boolean;
    description: string;
    applicability: DiscountApplicability;
    entityId?: string;
}

/**
 * FINANCIAL & ACCOUNTING TYPES
 */
export interface NominalCode { 
    id: string; 
    code: string;
    name: string;
    secondaryCode?: string; // NEW: Added to support display in management tab
    description?: string;
}

export type NominalCodeItemType = 'Labor' | 'Part' | 'MOT' | 'Purchase' | 'CourtesyCar' | 'Storage';

export interface NominalCodeRule { 
    id: string; 
    priority: number;
    entityId: string; // 'all' or entity ID
    itemType: NominalCodeItemType;
    keywords: string; // Comma separated
    excludeKeywords: string; // Comma separated
    supplierKeywords?: string; // NEW: Comma separated for supplier matching
    nominalCodeId: string;
}

export interface TaxRate {
    id: string;
    code?: string;
    rate?: number;
    name?: string;
}

/**
 * ESTIMATE & INVOICE TYPES
 */
export interface EstimateLineItem {
    id: string;
    description: string;
    quantity: number;
    unitPrice: number;
    unitCost?: number;
    taxCodeId?: string; // Required by your error logs
    servicePackageName?: string;
    // --- ADD/VERIFY THESE OPTIONAL PROPERTIES ---
    partId?: string;
    partNumber?: string;
    isStock?: boolean;
    fromStock?: boolean;           // Added for JobEstimateTab
    isPackage?: boolean;
    isPackageComponent?: boolean;
    servicePackageId?: string;
    isOptional?: boolean;
    isLabor?: boolean;             // Added to fix "isLabor does not exist"
    
    // Purchase Order & Supplier fields
    supplierId?: string;           // Added for supplier selection
    purchaseOrderLineItemId?: string; // Added for PO tracking
    
    // Other functional fields
    media?: any[];                 // Added for media attachments
    preCalculatedVat?: number;     // Added for tax calculations
    
    type?: 'labor' | 'part' | 'package';
    receivedQuantity?: number;
    optionGroupId?: string;        // For grouping mutual options (e.g. Option 1 vs Option 2)
    optionLabel?: string;          // e.g. "Option 1", "Option 2"
    nominalCodeId?: string;        // Per-line nominal code override
}

export interface EstimateVersionSnapshot {
    version: number;
    sentAt: string;
    sentByUserId?: string;
    totalNet: number;
    totalVat: number;
    totalGross: number;
    lineItems: EstimateLineItem[];
    approvedAt?: string;
}

export interface EstimateOverrideRecord {
    id: string;
    timestamp: string;
    userId: string;
    source: 'check_in' | 'verbal_approval' | 'manual_override';
    reason: string;
    addedDescription?: string;
    deltaGross: number;
}

export interface Estimate {
    id: string;
    estimateNumber?: string;
    vehicleId: string;
    customerId: string;
    issueDate: string; 
    expiryDate: string; 
    status: 'Draft' | 'Sent' | 'Approved' | 'Rejected' | 'Converted to Job' | 'Closed';
    lineItems: EstimateLineItem[];
    description?: string;
    notes?: string;
    jobId?: string;
    entityId?: string;
    createdByUserId?: string;
    media?: any[];
    linkedInquiryId?: string;
    discountCodeId?: string;
    hasNewReply?: boolean;
    requestedDate?: string;
    version?: number;
    sentHistory?: EstimateVersionSnapshot[];
    authorizedOverrides?: EstimateOverrideRecord[];
    hasUnnotifiedChanges?: boolean;
}

export interface PrintOptions {
    showInvoice?: boolean;
    showTechNotes?: boolean;
    showInspections?: boolean;
    showMedia?: boolean;
    invoiceNotes?: string;
}

export interface Invoice {
    id: string;
    vehicleId: string;
    customerId: string;
    issueDate: string; 
    dueDate: string; 
    paymentDate?: string;
    status: 'Draft' | 'Sent' | 'Part Paid' | 'Paid' | 'Overdue' | 'Archived' | 'Archived Not Paid';
    lineItems: any[];
    payments: Payment[];
    totalNet?: number;
    totalVat?: number;
    totalAmount?: number;
    notes?: string;
    financeNotes?: string;
    entityId?: string;
    jobId?: string;
    createdByUserId?: string;
    saleVehicleId?: string;
    storageBookingId?: string;
    grandTotal?: number;
    printOptions?: PrintOptions;
}

export interface Payment {
    amount: number;
    date: string; 
    method: 'Card' | 'Bank Transfer' | 'Cash' | 'BACS' | 'Other';
    notes?: string;
}

/**
 * PURCHASE & INVENTORY TYPES
 */
export interface PurchaseOrderLineItem {
    id: string;
    partId?: string;
    partNumber: string;
    description: string;
    quantity: number;
    unitPrice: number;
    taxCodeId?: string;
    supplierId?: string;
    receivedQuantity?: number;
    returnStatus?: 'None' | 'Pending';
    jobLineItemId?: string;
    purchaseOrderId?: string;
}

export type PurchaseOrderStatus = 'Draft' | 'Ordered' | 'Partially Received' | 'Received' | 'Cancelled' | 'Awaiting Supplier Action' | 'Finalized';

export interface PurchaseOrderRfqLineQuote {
    poLineItemId: string;
    partNumber?: string;
    description?: string;
    quantity: number;
    quotedUnitPrice?: number;
    available?: boolean;
    leadTime?: string;
}

export interface PurchaseOrderRfqQuote {
    id: string;
    supplierId: string;
    supplierName: string;
    supplierEmail?: string;
    rfqRef: string;
    status: 'Sent' | 'Quoted' | 'Declined' | 'Awarded';
    sentAt: string;
    respondedAt?: string;
    totalQuotedNet?: number;
    leadTimeSummary?: string;
    replyMessage?: string;
    replyFromEmail?: string;
    replyMessageId?: string;
    lineQuotes?: PurchaseOrderRfqLineQuote[];
}

export interface PurchaseOrder { 
    id: string; 
    poNumber?: string;
    status?: PurchaseOrderStatus; 
    supplierId?: string;
    entityId?: string;
    vehicleRegistrationRef?: string;
    orderDate?: string; 
    supplierInvoiceDate?: string; // Receipted supplier invoice date (YYYY-MM-DD)
    notes?: string;
    lineItems?: PurchaseOrderLineItem[];
    supplierReference?: string;
    secondarySupplierReference?: string;
    jobId?: string;
    type?: 'Standard' | 'Credit';
    history?: { userId: string; timestamp: string; status: string; }[];
    pdfUrl?: string;
    pdfGeneratedAt?: string;
    createdByUserId?: string;
    expectedDeliveryDate?: string; // Optional expected delivery date (YYYY-MM-DD)
    rfqQuotes?: PurchaseOrderRfqQuote[];
}

export interface ChargingEvent {
    id: string;
    chargerId: string;
    startDate: string;
    endDate: string | null;
}

export interface Part { 
    id: string; 
    searchField?: string; 
    partNumber: string; 
    description: string;
    stockQuantity: number;
    costPrice: number;
    salePrice: number;
    taxCodeId?: string;
    defaultSupplierId?: string;
    isStockItem: boolean;
    alternateSupplierIds?: string[];
}

export interface Supplier { 
    id: string; 
    name?: string;
    email?: string;
    phone?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    postcode?: string;
    shortCode?: string;
    contactName?: string;
}

/**
 * BUSINESS & ENTITY TYPES
 */
export interface WorkingHoursConfig {
    startHour: number;
    endHour: number;
    isOpenSaturday: boolean;
    saturdayStartHour?: number;
    saturdayEndHour?: number;
    isOpenSunday: boolean;
    region: 'england-and-wales' | 'scotland' | 'northern-ireland';
}

export type DocumentBlockType = 
    | 'header_logo'
    | 'document_meta'
    | 'customer_details'
    | 'vehicle_details'
    | 'narrative_description'
    | 'tasks_packages'
    | 'parts_items'
    | 'labour_summary'
    | 'financial_totals'
    | 'bank_details'
    | 'terms_signoff'
    | 'footer_legal'
    | 'inspection_summary'
    | 'excess_liability'
    | 'driver_licence';

export type DocumentContainerStyle = 'standard' | 'boxed' | 'highlight' | 'card' | 'banner' | 'minimal';
export type DocumentContainerColor = 'default' | 'slate' | 'indigo' | 'blue' | 'sky' | 'emerald' | 'amber' | 'rose' | 'purple' | 'dark';
export type DocumentTextColor = 'default' | 'dark' | 'white' | 'slate' | 'indigo' | 'blue' | 'emerald' | 'amber' | 'rose' | 'purple';

export interface DocumentBlockConfig {
    id: string;
    type: DocumentBlockType;
    title?: string;
    visible: boolean;
    order: number;
    settings?: {
        logoPosition?: 'left' | 'center' | 'right';
        logoHeight?: number;
        showPrices?: boolean;
        showPartNumbers?: boolean;
        showTechnicianNotes?: boolean;
        showSignatureBox?: boolean;
        showCustomerSignature?: boolean;
        showTechnicianSignature?: boolean;
        showBankDetails?: boolean;
        showVatBreakdown?: boolean;
        showVehicleDiagram?: boolean;
        columns?: 1 | 2 | 3;
        style?: DocumentContainerStyle;
        containerColor?: DocumentContainerColor;
        textColor?: DocumentTextColor;
        customNarrative?: string;
        customNarrativeText?: string;
        customTermsText?: string;
        customFooterText?: string;
        customBankNarrative?: string;
        customBankName?: string;
        customSortCode?: string;
        customAccountNumber?: string;
        showVatNumber?: boolean;
        showCompanyNumber?: boolean;
        pageBreakBefore?: boolean;
        fontSize?: 'small' | 'medium' | 'large';
        showCustomerName?: boolean;
        showCompanyName?: boolean;
        showCustomerAddress?: boolean;
        showCustomerPhone?: boolean;
        showCustomerEmail?: boolean;
    };
}

export type ConfigurableDocumentType =
    | 'job_card'
    | 'invoice'
    | 'estimate'
    | 'sor_contract'
    | 'test_ride_waiver'
    | 'storage_agreement'
    | 'courtesy_car'
    | 'rental_agreement';

export interface DocumentTemplateConfig {
    id?: string;
    name?: string;
    documentType: ConfigurableDocumentType;
    blocks: DocumentBlockConfig[];
    accentColor?: string;
    fontFamily?: string;
    fontSize?: 'small' | 'medium' | 'large';
    headerStyle?: 'modern' | 'classic' | 'compact';
    updatedAt?: string;
}

export interface DocumentLayoutSettings {
    logoPosition?: 'left' | 'right' | 'center' | 'none';
    brandingPosition?: 'left' | 'right' | 'center' | 'none';
    detailsPosition?: 'left' | 'right' | 'center' | 'none';
    vehiclePosition?: 'left' | 'right' | 'center' | 'none';
    customerPosition?: 'left' | 'right' | 'center' | 'none';
    estimateNumberPosition?: 'left' | 'right'; // Legacy alias for detailsPosition
    logoHeight?: number;
    primaryColor?: string;
    accentColor?: string;
    showBankDetails?: boolean;
    showVatBreakdown?: boolean;
    headerStyle?: 'minimal' | 'bold' | 'classic';
    fontSize?: 'small' | 'medium' | 'large';
    showCustomerName?: boolean;
    showCompanyName?: boolean;
    showCustomerAddress?: boolean;
    showCustomerPhone?: boolean;
    showCustomerEmail?: boolean;
}

export interface BusinessEntity {
    id: string;
    name?: string;
    email?: string;
    shortCode?: string;
    laborRate?: number;
    laborCostRate?: number;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    postcode?: string;
    phone?: string;
    vatNumber?: string;
    companyNumber?: string;
    logoUrl?: string;
    type?: 'Workshop' | 'Sales' | 'Storage' | 'Rentals';
    dealershipAssetType?: 'car' | 'motorcycle' | 'both';
    defaultWorkshopEntityId?: string;
    dailyCapacityHours?: number;
    bankAccountName?: string;
    bankSortCode?: string;
    bankAccountNumber?: string;
    invoiceFooterText?: string;
    termsAndConditions?: string;
    logoImageId?: string;
    defaultWeeklyStorageRate?: number;
    color?: string;
    
    // Reminder Templates
    motReminderEmailTemplate?: string;
    motReminderSmsTemplate?: string;
    taxReminderEmailTemplate?: string;
    taxReminderSmsTemplate?: string;
    serviceReminderEmailTemplate?: string;
    serviceReminderSmsTemplate?: string;
    winterCheckReminderEmailTemplate?: string;
    winterCheckReminderSmsTemplate?: string;
    marketingReminderEmailTemplate?: string;
    marketingReminderSmsTemplate?: string;
    
    // Document Templates
    estimateTemplateId?: string;
    invoiceTemplateId?: string;
    estimateTemplateName?: string;
    invoiceTemplateName?: string;
    
    // Terms and Conditions
    courtesyCarTermsAndConditions?: string;
    rentalTermsAndConditions?: string;
    sorTermsAndConditions?: string;
    storageTermsAndConditions?: string;
    testDriveWaiverTerms?: string;
    defaultTestDriveExcess?: number;
    
    workingHours?: WorkingHoursConfig;
    layoutSettings?: DocumentLayoutSettings;
    jobCardLayout?: DocumentTemplateConfig;
    invoiceLayout?: DocumentTemplateConfig;
    estimateLayout?: DocumentTemplateConfig;
    sorContractLayout?: DocumentTemplateConfig;
    testRideWaiverLayout?: DocumentTemplateConfig;
    storageAgreementLayout?: DocumentTemplateConfig;
    courtesyCarLayout?: DocumentTemplateConfig;
    rentalAgreementLayout?: DocumentTemplateConfig;
    enableLaborTracking?: boolean;
}

export interface Engineer { 
    id: string; 
    name: string; 
    entityId?: string;
    specialization?: string;
    hourlyRate?: number;
    transferredToEntityId?: string | null;
    transferredFromEntityId?: string;
    isTransferred?: boolean;
    transferReason?: string;
    transferredAt?: string;
}

export type ServicePackageVerificationStatus = 'unverified' | 'pending_verification' | 'verified';

export interface ServicePackage {
    id: string;
    entityId?: string;
    name?: string;
    description?: string;
    totalPrice?: number;
    totalPriceNet?: number;
    totalPriceVat?: number;
    totalCost?: number;
    isMixedVat?: boolean;
    costItems?: EstimateLineItem[]; 
    applicableMake?: string;
    applicableModel?: string;
    applicableVariant?: string;
    applicableEngineSize?: number;
    taxCodeId?: string;
    isActive?: boolean;
    isStorageCharge?: boolean;
    storageBookingId?: string;
    verificationStatus?: ServicePackageVerificationStatus;
    verificationSubmittedAt?: string;
    verificationSubmittedBy?: string;
    verificationSourceJobId?: string;
    verificationSourceInvoiceId?: string;
    verificationNotes?: string;
    pendingVerificationItems?: EstimateLineItem[];
    pendingApplicableMake?: string;
    pendingApplicableModel?: string;
    pendingApplicableVariant?: string;
    pendingApplicableEngineSize?: number;
    verifiedAt?: string;
    verifiedBy?: string;
}

/**
 * INSPECTION & CHECKLIST TYPES
 */
export type ChecklistItemStatus = 'ok' | 'attention' | 'urgent' | 'na';

export interface ChecklistItem {
    id: string;
    label: string;
    status?: ChecklistItemStatus;
    comment?: string;
}

export interface ChecklistSection {
    id: string;
    title: string;
    items: ChecklistItem[];
    pageBreakBefore?: boolean;
    comments?: string;
}

export interface InspectionItemTemplate { id: string; label: string; }
export interface InspectionSectionTemplate { id: string; title: string; items: InspectionItemTemplate[]; pageBreakBefore?: boolean; }

export interface InspectionTemplate {
    id: string;
    name: string;
    sections: ChecklistSection[];
    isDefault?: boolean;
    description?: string;
}

export type FindingCategory = 
    | 'Brakes' 
    | 'Tyres' 
    | 'Leaks & Fluids' 
    | 'Suspension & Steering' 
    | 'Exhaust' 
    | 'Engine & Drivetrain' 
    | 'Electrical' 
    | 'Body & Glass' 
    | 'Other';

export type FindingSeverity = 'urgent' | 'attention' | 'ok';

export type FindingStatus = 
    | 'Pending Review' 
    | 'Estimate Created' 
    | 'Sent to Customer' 
    | 'Authorised' 
    | 'Declined' 
    | 'Completed';

export interface InspectionFinding {
    id: string;
    jobId: string;
    category: FindingCategory;
    itemLabel: string;
    severity: FindingSeverity; // 'urgent' (🔴 Red / Immediate), 'attention' (🟡 Amber / Advisory), 'ok' (🟢 Green)
    notes: string;
    photos?: { id: string; name?: string; uploadedAt: string }[];
    suggestedLabourHours?: number;
    suggestedParts?: string;
    status: FindingStatus;
    createdAt: string;
    createdByUserId: string;
    createdByName?: string;
    estimateId?: string;
}

/**
 * INQUIRY & COMMUNICATIONS
 */
export type ActionStatus = 
    | 'New Mail' 
    | 'Email Sent' 
    | 'Email Responded' 
    | 'Call Required' 
    | 'Voicemail Left' 
    | 'Estimate Required' 
    | 'Estimate Sent' 
    | 'Estimate Approved' 
    | 'Estimate Rejected' 
    | 'Internal Review';

export interface InquiryLog {
    id: string;
    timestamp: string;
    userId: string;
    actionType?: string;
    notes: string;
}

export interface InquiryAgentPlan {
    generatedAt: string;
    intent: 'quote_request' | 'booking_request' | 'status_update' | 'approval' | 'general_enquiry' | 'spam_or_internal';
    confidence: 'high' | 'medium' | 'low';
    summary: string;
    recommendedStage: 'Triage' | 'Our Action' | 'Waiting on Customer' | 'Scheduled';
    recommendedActionLabel: string;
    recommendedActionType: 'create_estimate' | 'send_reply' | 'book_job' | 'chase_customer' | 'review_triage';
    extractedVrm?: string;
    extractedVehicle?: string;
    suggestedPackageNames?: string[];
    draftReply?: string;
}

export interface Inquiry {
    id: string;
    entityId?: string;
    createdAt: string;
    fromName: string;
    fromContact: string; // Legacy
    fromEmail?: string;
    fromPhone?: string;
    subject?: string;
    internetMessageId?: string;
    message: string;
    takenByUserId: string;
    assignedToUserId?: string;
    assignedToEntityId?: string;
    status: 'Triage' | 'Inbox' | 'New Requests' | 'Our Action' | 'Waiting on Customer' | 'Online Approved' | 'Scheduled' | 'Closed';
    linkedCustomerId?: string;
    linkedVehicleId?: string;
    vehicleRegistration?: string;
    vehicleMake?: string;
    vehicleModel?: string;
    vehicleYear?: string;
    vehicleVin?: string;
    vehicleMotExpiry?: string;
    vehicleManufactureDate?: string;
    postcode?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    county?: string;
    linkedEstimateId?: string;
    actionNotes?: string;
    closedReason?: string;
    linkedPurchaseOrderIds?: string[];
    linkedJobId?: string;
    media?: any[];
    logs?: InquiryLog[];
    followUpDate?: string;
    expectedScheduledDate?: string;
    inquiryNumber?: string;
    hasNewReply?: boolean;
    isUrgent?: boolean;
    actionStatus?: ActionStatus;
    aiNextStepSuggestion?: string;
    agentPlan?: InquiryAgentPlan;
}

/**
 * LOGGING & SYSTEM ADMIN
 */
export interface AuditLog {
    id: string;
    timestamp: Timestamp;
    userId: string;
    action: 'CREATE' | 'UPDATE' | 'DELETE';
    entity: string; 
    entityId: string;
    details: string;
}

export interface BackupSchedule {
    enabled: boolean;
    times: string[];
    lastRun?: string;
    lastSuccess?: string;
}
/**
 * RENTAL & BOOKING TYPES
 */
export interface RentalBooking {
    id: string;
    entityId: string;
    customerId: string;
    rentalVehicleId: string; // Changed from vehicleId to match AppModals
    startDate: string;
    endDate: string;
    status: 'Draft' | 'Confirmed' | 'Active' | 'Completed' | 'Cancelled';
    notes?: string;
    totalPrice?: number;
    totalCost?: number;
    bookingType?: 'Courtesy Car' | 'Rental';
    jobId?: string;
    createdByUserId?: string;
    checkOutDetails?: {
        mileage: number;
        fuelLevel: number;
        conditionNotes: string;
        timestamp: string;
        damagePoints: VehicleDamagePoint[];
    };
    checkInDetails?: {
        mileage: number;
        fuelLevel: number;
        conditionNotes: string;
        timestamp: string;
        damagePoints: VehicleDamagePoint[];
    };
    additionalCharges?: { id: string; description: string; amount: number; }[];
}

export interface RentalVehicle {
    id: string;
    entityId: string;
    make?: string;
    model?: string;
    registration?: string;
    damageCheckImageId?: string | null;
    damageMarkerColors: {
        checkOut: string;
        checkIn: string;
    };
    weeklyRate?: number;
    dailyRate?: number;
    status?: string;
    type?: string;
    defaultRentalDays?: number;
}

export interface StorageBooking {
    id: string;
    entityId: string;
    vehicleId: string;
    customerId: string;
    locationId: string;
    slotIdentifier: string;
    startDate: string;
    endDate?: string | null;
    weeklyRate: number;
    notes?: string;
    keyNumber?: number;
    status?: 'Active' | 'Closed' | 'Cancelled';
    lastBilledDate?: string | null;
    invoiceIds?: string[];
    chargingHistory?: ChargingEvent[];
    media?: SaleMediaItem[];
    checkInPhotos?: CheckInPhoto[];
    checkOutPhotos?: CheckInPhoto[];
    mileage?: number;
}
export type AbsenceType = 'Holiday' | 'Sickness' | 'Compassionate' | 'Appointment' | 'Unpaid Leave' | 'Unauthorised' | 'Race Support' | 'Training' | 'Compulsory';
export type AbsenceRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export interface AbsenceRequest {
    id: string;
    userId: string;
    approverId?: string;
    startDate: string;
    endDate: string;
    isHalfDayStart?: boolean;
    isHalfDayEnd?: boolean;
    type: AbsenceType;
    status: AbsenceRequestStatus;
    daysTaken: number;
    withoutPriorNotice?: boolean;
    reason?: string;
    notes?: string;
    requestedAt?: string;
    actionedAt?: string;
    rejectionReason?: string;
}

export interface SaleMediaItem {
    id: string;
    type: 'Photo' | 'Document';
    name: string;
    uploadedAt: string;
}

export interface SaleUpsell {
    id: string;
    description: string;
    costPrice: number;
    salePrice: number;
}

export interface SalePrepCost {
    id: string;
    type: 'Invoice' | 'OneOff';
    description: string;
    cost: number;
    sourceId?: string;
}

export interface SaleOverhead {
    id: string;
    description: string;
    cost: number;
    sourcePackageId?: string;
}

export interface SaleNonRecoverableCost {
    id: string;
    description: string;
    cost: number;
}

export interface SaleVehicle {
    id: string;
    make?: string;
    model?: string;
    registration?: string;
    vin?: string;
    price?: number;
    status: 'Available' | 'Reserved' | 'Sold' | 'Internal' | 'For Sale';
    assetCategory?: 'car' | 'motorcycle';
    stockClass?: 'New' | 'Used' | 'Demo' | 'SOR';
    otrCharges?: number;
    insuranceExcessAmount?: number;
    catalogModelId?: string;
    selectedColour?: string;
    selectedOptionIds?: string[];
    heroImageUrl?: string;
    // Add these missing fields:
    vehicleId?: string; 
    entityId?: string;
    invoiceId?: string;
    stockNumber?: string;
    year?: number;
    mileage?: number;
    description?: string;
    images?: string[];
    createdAt?: string;
    updatedAt?: string;
    saleType?: 'Sale or Return' | 'Stock';
    purchasePrice?: number;
    prepCosts?: any[];
    overheads?: any[];
    upsells?: any[];
    nonRecoverableCosts?: any[];
    depositAmount?: number;
    depositDate?: string | null;
    keyNumber?: number;
    versions?: SaleVersion[];
    activeVersionId?: string;
    media?: SaleMediaItem[];
    finalSalePrice?: number;
    soldDate?: string;
    buyerCustomerId?: string;
    chargingHistory?: ChargingEvent[];
    aiSalesNotes?: { role: 'user' | 'model'; text: string; createdAt?: string }[];
}

export interface SaleVersion {
    versionId: string;
    createdAt: string;
    listPrice: number;
    sorReturnPrice?: number;
}

export type SalesPipelineStage = 'Enquiry' | 'Test Drive / Ride Booked' | 'Quote Sent' | 'Deposit Taken' | 'Won' | 'Lost';

export type ProspectActivityType = 'Note' | 'Call' | 'Email' | 'SMS' | 'WhatsApp' | 'Test Drive/Ride' | 'Quote' | 'Deposit' | 'Stage Change';

export interface ProspectActivityEntry {
    id: string;
    timestamp: string;
    userId?: string;
    userName?: string;
    type: ProspectActivityType;
    summary: string;
}

export type ProspectClassification =
    | 'New Lead'
    | 'Qualified Prospect'
    | 'Hot Buyer'
    | 'Repeat / Existing Customer'
    | 'Trade / Broker'
    | 'Dormant';

export type ProspectPurchaseType = 'Cash' | 'Finance / PCP / HP' | 'Part-Exchange + Cash' | 'SOR / Consignment';

export interface Prospect {
    id: string;
    name: string;
    email: string;
    phone?: string;
    source?: string;
    status: 'Active' | 'New' | 'Contacted' | 'Qualified' | 'Lost' | 'Converted' | 'Archived';
    pipelineStage?: SalesPipelineStage;
    assetCategory?: 'car' | 'motorcycle';
    interestLevel?: 'Hot' | 'Warm' | 'Cold';
    leadClassification?: ProspectClassification;
    purchaseType?: ProspectPurchaseType;
    budgetMax?: number;
    hasPartExchange?: boolean;
    partExchangeSummary?: string;
    partExchangeEstimatedValue?: number;
    nextFollowUpDate?: string;
    lastContactedAt?: string;
    lostReason?: string;
    activityLog?: ProspectActivityEntry[];
    notes?: string;
    desiredVehicle: string;
    interestedVehicleId?: string;
    linkedSaleVehicleId?: string;
    customerId?: string;
    entityId?: string;
    createdAt?: string;
    assignedUserId?: string;
    prospectingScore?: number;
}

export interface SaleOverheadPackage {
    id: string;
    name: string;
    cost?: number;
}

export interface SalesCatalogColourVariant {
    id: string;
    colourName: string;
    hexColor?: string;
    imageUrl?: string;
    storagePath?: string;
    priceDelta?: number;
    purchasePriceDelta?: number;
}

export interface SalesCatalogOption {
    id: string;
    name: string;
    category?: 'Factory Option' | 'Dealer Accessory' | 'Warranty / Pack';
    price: number;
    costPrice?: number;
}

export interface SalesCatalogModel {
    id: string;
    entityId?: string;
    assetCategory: 'car' | 'motorcycle';
    make: string;
    model: string;
    year?: number;
    baseListPrice: number;
    basePurchasePrice?: number;
    otrCharges?: number;
    defaultExcessAmount?: number;
    specSummary?: string;
    defaultImageUrl?: string;
    colourVariants: SalesCatalogColourVariant[];
    options?: SalesCatalogOption[];
    updatedAt: string;
}

export interface SalesBrochure {
    id: string;
    title: string;
    make?: string;
    model?: string;
    assetCategory: 'car' | 'motorcycle' | 'both';
    entityId?: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    downloadUrl: string;
    storagePath: string;
    description?: string;
    createdAt: string;
    uploadedByUserId?: string;
}

export interface TestRideBooking {
    id: string;
    entityId?: string;
    assetCategory: 'car' | 'motorcycle';
    leadId?: string;
    customerId?: string;
    customerName: string;
    customerPhone?: string;
    customerEmail?: string;
    saleVehicleId?: string;
    vehicleLabel: string;
    registration?: string;
    vin?: string;
    keyNumber?: number;
    scheduledDate: string;
    scheduledTime: string;
    durationMinutes: number;
    status: 'Booked' | 'Checked Out' | 'Returned' | 'Cancelled';
    dvlaCheckCode?: string;
    licenceNumber?: string;
    licenceFrontUrl?: string;
    licenceFrontPath?: string;
    licenceBackUrl?: string;
    licenceBackPath?: string;
    licenceMediaExpiresAt?: string;
    licencePurgedAt?: string;
    insuranceExcessAmount: number;
    mileageOut?: number;
    mileageIn?: number;
    conditionNotesOut?: string;
    conditionNotesIn?: string;
    damageReportedOnReturn?: boolean;
    damageFeeCharged?: number;
    waiverAccepted: boolean;
    waiverSignatureDataUrl?: string;
    waiverSignedAt?: string;
    checkedOutAt?: string;
    returnedAt?: string;
    createdAt: string;
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | string;

export interface AuditLogEntry {
    id: string;
    timestamp: string;
    userId: string;
    action: string;
    details: string;
    entityType?: string;
    entityId?: string;
}

export type ReminderType = 'MOT' | 'Tax' | 'Service' | 'Winter Check' | 'Marketing' | 'Other';
export type ReminderStatus = 'Pending' | 'Sent' | 'Failed' | 'Dismissed';

export type RollingCommsFrequency = 'Daily' | 'Weekly' | 'Monthly';

export interface RollingCommsConfig {
    enabled: boolean;
    leadTimeDays: number; // e.g. 60 days
    frequency: RollingCommsFrequency;
    includeMot: boolean;
    includeTax: boolean;
    includeService?: boolean;
    lastRunDate?: string;
    nextRunDate?: string;
    channelPreference: 'Email' | 'SMS' | 'Both';
    autoSend: boolean;
}

export interface Reminder {
    id: string;
    vehicleId?: string;
    customerId: string;
    type: ReminderType;
    date?: string;
    status: ReminderStatus;
    dueDate?: string;
    eventName?: string;
    emailSubject?: string;
    customHtmlBody?: string;
    createdAt?: string;
    actionedAt?: string;
}

export interface StorageBookingSummary {
    id: string;
    entityId: string;
    vehicleId: string;
    customerId: string;
    startDate?: string;
    endDate?: string;
    status?: string;
}

export interface StorageLocation {
    id: string;
    entityId?: string;
    name: string;
    capacity: number;
    weeklyRate?: number;
}

export interface BatteryCharger {
    id: string;
    name: string;
    locationDescription?: string;
    entityId?: string;
}

export interface DraggedSegmentData {
    parentJobId: string;
    segmentId: string;
    duration: number;
}

export interface FinancialBaseline {
    id: string;
    entityId: string;
    month: string; // "YYYY-MM"
    salaries: number;
    rentRates: number;
    utilities: number;
    nonBudgetedCosts: number;
    otherOverheads: number;
    // Overrides for months prior to system go-live
    historicalRevenue?: number;
    historicalCostOfSales?: number;
}

export interface TrainingRecord {
    id: string; // `${userId}__${moduleId}`
    userId: string;
    moduleId: string;
    completedVersion: string;
    score: number; // percentage 0-100
    passed: boolean;
    cpdMinutes: number;
    attempts: number;
    completedAt: string;
    acknowledgedAt?: string;
}
