import { DocumentBlockConfig, DocumentTemplateConfig, DocumentBlockType, ConfigurableDocumentType, BusinessEntity } from '../../types';

export const ALL_CONTRACT_DOC_TYPES: ConfigurableDocumentType[] = [
    'sor_contract',
    'test_ride_waiver',
    'storage_agreement',
    'courtesy_car',
    'rental_agreement'
];

export const ALL_CONFIGURABLE_DOC_TYPES: ConfigurableDocumentType[] = [
    'job_card',
    'invoice',
    'estimate',
    ...ALL_CONTRACT_DOC_TYPES
];

export const DOCUMENT_TYPE_META: Record<ConfigurableDocumentType, {
    label: string;
    shortLabel: string;
    sampleRef: string;
    refLabel: string;
    entityLayoutKey: keyof Pick<
        BusinessEntity,
        | 'jobCardLayout'
        | 'invoiceLayout'
        | 'estimateLayout'
        | 'sorContractLayout'
        | 'testRideWaiverLayout'
        | 'storageAgreementLayout'
        | 'courtesyCarLayout'
        | 'rentalAgreementLayout'
    >;
}> = {
    job_card: { label: 'Job Card Layout', shortLabel: 'Job Card', sampleRef: 'JOB-2026-0842', refLabel: 'JOB CARD NUMBER', entityLayoutKey: 'jobCardLayout' },
    invoice: { label: 'Invoice Layout', shortLabel: 'Invoice', sampleRef: 'INV-2026-1194', refLabel: 'INVOICE NUMBER', entityLayoutKey: 'invoiceLayout' },
    estimate: { label: 'Estimate / Quote', shortLabel: 'Estimate', sampleRef: 'EST-2026-0315', refLabel: 'ESTIMATE NUMBER', entityLayoutKey: 'estimateLayout' },
    sor_contract: { label: 'SOR Contract', shortLabel: 'SOR Contract', sampleRef: 'SOR-2026-0048', refLabel: 'SOR AGREEMENT REF', entityLayoutKey: 'sorContractLayout' },
    test_ride_waiver: { label: 'Test Drive / Ride Waiver', shortLabel: 'Test Waiver', sampleRef: 'TRW-2026-0112', refLabel: 'WAIVER REFERENCE', entityLayoutKey: 'testRideWaiverLayout' },
    storage_agreement: { label: 'Storage Agreement', shortLabel: 'Storage', sampleRef: 'STR-2026-0029', refLabel: 'STORAGE CONTRACT REF', entityLayoutKey: 'storageAgreementLayout' },
    courtesy_car: { label: 'Courtesy Vehicle Agreement', shortLabel: 'Courtesy Car', sampleRef: 'CCV-2026-0074', refLabel: 'COURTESY AGREEMENT REF', entityLayoutKey: 'courtesyCarLayout' },
    rental_agreement: { label: 'Rental Agreement', shortLabel: 'Rental', sampleRef: 'RNT-2026-0019', refLabel: 'RENTAL AGREEMENT REF', entityLayoutKey: 'rentalAgreementLayout' }
};

export interface BlockDefinition {
    type: DocumentBlockType;
    label: string;
    description: string;
    icon: string;
    applicableTo: ConfigurableDocumentType[];
    defaultTitle: string;
    supportedSettings: {
        canChangeTitle?: boolean;
        hasLogoControls?: boolean;
        hasPriceToggle?: boolean;
        hasPartNumbersToggle?: boolean;
        hasTechNotesToggle?: boolean;
        hasSignatureControls?: boolean;
        hasBankToggle?: boolean;
        hasBankControls?: boolean;
        hasVatToggle?: boolean;
        hasCompanyRegToggle?: boolean;
        hasColumnsControl?: boolean;
        hasCustomNarrative?: boolean;
        hasCustomTerms?: boolean;
        hasCustomFooter?: boolean;
        hasStyleControl?: boolean;
        hasCustomerFieldsToggle?: boolean;
    };
}

export const BLOCK_DEFINITIONS: Record<DocumentBlockType, BlockDefinition> = {
    header_logo: {
        type: 'header_logo',
        label: 'Header & Company Logo',
        description: 'Company logo, registered name, address, contact numbers, and VAT/Company registration details.',
        icon: 'Building2',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Company Header',
        supportedSettings: {
            hasLogoControls: true,
            hasVatToggle: true,
            hasCompanyRegToggle: true,
            hasStyleControl: true,
        }
    },
    document_meta: {
        type: 'document_meta',
        label: 'Document Details & Reference',
        description: 'Document number (Job # / Invoice #), issue date, due date, PO reference, account code, and technician.',
        icon: 'FileText',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Document Reference',
        supportedSettings: {
            hasStyleControl: true,
        }
    },
    customer_details: {
        type: 'customer_details',
        label: 'Customer & Billing Info',
        description: 'Customer full name, billing address, telephone, email address, and account reference.',
        icon: 'User',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Customer Details',
        supportedSettings: {
            canChangeTitle: true,
            hasStyleControl: true,
            hasCustomerFieldsToggle: true,
        }
    },
    vehicle_details: {
        type: 'vehicle_details',
        label: 'Vehicle Information',
        description: 'Registration plate, make, model, year, VIN/Chassis, recorded mileage, key number, and fuel level.',
        icon: 'Car',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Vehicle Details',
        supportedSettings: {
            canChangeTitle: true,
            hasStyleControl: true,
        }
    },
    narrative_description: {
        type: 'narrative_description',
        label: 'Work Narrative & Customer Instructions',
        description: 'Customer reported faults, instructions, initial diagnostic findings, and workshop job narrative.',
        icon: 'AlignLeft',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Work Requested / Narrative',
        supportedSettings: {
            canChangeTitle: true,
            hasCustomNarrative: true,
            hasStyleControl: true,
        }
    },
    tasks_packages: {
        type: 'tasks_packages',
        label: 'Work Packages & Labour Tasks',
        description: 'Booked service packages, scheduled labour operations, estimated/actual hours, and assigned technicians.',
        icon: 'Wrench',
        applicableTo: ['job_card', 'invoice', 'estimate'],
        defaultTitle: 'Scheduled Tasks & Operations',
        supportedSettings: {
            canChangeTitle: true,
            hasPriceToggle: true,
            hasTechNotesToggle: true,
            hasStyleControl: true,
        }
    },
    parts_items: {
        type: 'parts_items',
        label: 'Parts Used & Consumables',
        description: 'Itemized parts table: part numbers, descriptions, quantity, unit net prices, VAT rates, and extended totals.',
        icon: 'Package',
        applicableTo: ['job_card', 'invoice', 'estimate'],
        defaultTitle: 'Parts & Materials',
        supportedSettings: {
            canChangeTitle: true,
            hasPriceToggle: true,
            hasPartNumbersToggle: true,
            hasStyleControl: true,
        }
    },
    labour_summary: {
        type: 'labour_summary',
        label: 'Labour Time Tracking & Sign-off',
        description: 'Summary of workshop labour hours, technician punch time, and engineer sign-off stamps.',
        icon: 'Clock',
        applicableTo: ['job_card'],
        defaultTitle: 'Labour & Time Allocation',
        supportedSettings: {
            canChangeTitle: true,
            hasPriceToggle: true,
            hasStyleControl: true,
        }
    },
    inspection_summary: {
        type: 'inspection_summary',
        label: 'Vehicle Inspection & Checklist',
        description: 'Safety check summary, tyre tread depths, brake measurements, fluid checks, and vehicle damage diagram.',
        icon: 'CheckSquare',
        applicableTo: ['job_card', 'invoice', 'estimate', 'sor_contract', 'storage_agreement', 'rental_agreement'],
        defaultTitle: 'Vehicle Safety & Inspection',
        supportedSettings: {
            canChangeTitle: true,
            hasStyleControl: true,
        }
    },
    financial_totals: {
        type: 'financial_totals',
        label: 'Financial Summary & Totals',
        description: 'Subtotal (Parts + Labour), VAT breakdown per tax rate, grand total, deposits applied, and balance due.',
        icon: 'Calculator',
        applicableTo: ['invoice', 'estimate', 'job_card', 'sor_contract', 'storage_agreement', 'rental_agreement'],
        defaultTitle: 'Financial Summary',
        supportedSettings: {
            canChangeTitle: true,
            hasVatToggle: true,
            hasStyleControl: true,
        }
    },
    bank_details: {
        type: 'bank_details',
        label: 'Bank & Remittance Details',
        description: 'Bank name, sort code, account number, payment reference, and accepted payment methods.',
        icon: 'CreditCard',
        applicableTo: ['invoice', 'estimate', 'sor_contract', 'storage_agreement', 'rental_agreement'],
        defaultTitle: 'Bank Remittance Details',
        supportedSettings: {
            canChangeTitle: true,
            hasBankToggle: true,
            hasBankControls: true,
            hasStyleControl: true,
        }
    },
    terms_signoff: {
        type: 'terms_signoff',
        label: 'Authorisation & Signatures',
        description: 'Legal authorization disclaimer, customer collection signature box, technician completion signature, and date.',
        icon: 'PenTool',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Authorisation & Handover',
        supportedSettings: {
            canChangeTitle: true,
            hasSignatureControls: true,
            hasCustomTerms: true,
            hasStyleControl: true,
        }
    },
    footer_legal: {
        type: 'footer_legal',
        label: 'Legal Footer & Notes',
        description: 'Registered company number, VAT registration, registered office, copyright, and invoice legal footer notes.',
        icon: 'Shield',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Legal Footer',
        supportedSettings: {
            canChangeTitle: true,
            hasCustomFooter: true,
            hasVatToggle: true,
            hasCompanyRegToggle: true,
            hasStyleControl: true,
        }
    },
    excess_liability: {
        type: 'excess_liability',
        label: 'Insurance Excess & Liability Terms',
        description: 'Highlighted financial excess notice, damage liability terms, SORN/insurance cover notice, or deposit responsibility.',
        icon: 'Shield',
        applicableTo: ALL_CONFIGURABLE_DOC_TYPES,
        defaultTitle: 'Insurance Excess & Liability',
        supportedSettings: {
            canChangeTitle: true,
            hasCustomNarrative: true,
            hasStyleControl: true,
        }
    },
    driver_licence: {
        type: 'driver_licence',
        label: 'Driver / Rider Licence & Verification',
        description: 'Driving licence number, DVLA check code, front/back verification status, and GDPR retention notice.',
        icon: 'User',
        applicableTo: ['test_ride_waiver', 'courtesy_car', 'rental_agreement'],
        defaultTitle: 'Driver / Rider Verification',
        supportedSettings: {
            canChangeTitle: true,
            hasStyleControl: true,
        }
    }
};

export const DEFAULT_JOB_CARD_BLOCKS: DocumentBlockConfig[] = [
    {
        id: 'block_header',
        type: 'header_logo',
        title: 'Company Header',
        visible: true,
        order: 1,
        settings: { logoPosition: 'right', logoHeight: 65, style: 'standard' }
    },
    {
        id: 'block_meta',
        type: 'document_meta',
        title: 'Job Card Details',
        visible: true,
        order: 2,
        settings: { style: 'highlight' }
    },
    {
        id: 'block_customer_vehicle',
        type: 'customer_details',
        title: 'Customer Details',
        visible: true,
        order: 3,
        settings: { 
            columns: 2, 
            style: 'boxed',
            showCompanyName: true,
            showCustomerName: true,
            showCustomerAddress: true,
            showCustomerPhone: true,
            showCustomerEmail: true
        }
    },
    {
        id: 'block_vehicle',
        type: 'vehicle_details',
        title: 'Vehicle Information',
        visible: true,
        order: 4,
        settings: { style: 'boxed' }
    },
    {
        id: 'block_narrative',
        type: 'narrative_description',
        title: 'Customer Instructions & Reported Faults',
        visible: true,
        order: 5,
        settings: { style: 'standard' }
    },
    {
        id: 'block_tasks',
        type: 'tasks_packages',
        title: 'Workshop Operations & Tasks',
        visible: true,
        order: 6,
        settings: { showPrices: false, showTechnicianNotes: true, style: 'standard' }
    },
    {
        id: 'block_parts',
        type: 'parts_items',
        title: 'Required Parts & Materials',
        visible: true,
        order: 7,
        settings: { showPrices: false, showPartNumbers: true, style: 'standard' }
    },
    {
        id: 'block_labour_summary',
        type: 'labour_summary',
        title: 'Technician Time Allocation',
        visible: true,
        order: 8,
        settings: { style: 'standard' }
    },
    {
        id: 'block_terms_signoff',
        type: 'terms_signoff',
        title: 'Authorisation & Sign-Off',
        visible: true,
        order: 9,
        settings: { showCustomerSignature: true, showTechnicianSignature: true, style: 'standard' }
    }
];

export const DEFAULT_INVOICE_BLOCKS: DocumentBlockConfig[] = [
    {
        id: 'inv_header_logo',
        type: 'header_logo',
        title: 'Company Letterhead',
        visible: true,
        order: 1,
        settings: { logoPosition: 'right', logoHeight: 70, style: 'minimal' }
    },
    {
        id: 'inv_doc_meta',
        type: 'document_meta',
        title: 'Invoice Details',
        visible: true,
        order: 2,
        settings: { style: 'banner', containerColor: 'indigo', textColor: 'white' }
    },
    {
        id: 'inv_customer',
        type: 'customer_details',
        title: 'Invoiced To',
        visible: true,
        order: 3,
        settings: { 
            style: 'standard',
            showCompanyName: true,
            showCustomerName: true,
            showCustomerAddress: true,
            showCustomerPhone: true,
            showCustomerEmail: true
        }
    },
    {
        id: 'inv_vehicle',
        type: 'vehicle_details',
        title: 'Vehicle Information',
        visible: true,
        order: 4,
        settings: { style: 'standard' }
    },
    {
        id: 'inv_narrative',
        type: 'narrative_description',
        title: 'Summary of Work Carried Out',
        visible: true,
        order: 5,
        settings: { style: 'standard' }
    },
    {
        id: 'inv_tasks',
        type: 'tasks_packages',
        title: 'Labour & Services Completed',
        visible: true,
        order: 6,
        settings: { showPrices: true, showTechnicianNotes: false, style: 'standard' }
    },
    {
        id: 'inv_parts',
        type: 'parts_items',
        title: 'Parts & Consumables',
        visible: true,
        order: 7,
        settings: { showPrices: true, showPartNumbers: true, style: 'standard' }
    },
    {
        id: 'inv_totals',
        type: 'financial_totals',
        title: 'Payment & VAT Summary',
        visible: true,
        order: 8,
        settings: { showVatBreakdown: true, style: 'highlight' }
    },
    {
        id: 'inv_bank',
        type: 'bank_details',
        title: 'Payment Methods & Bank Details',
        visible: true,
        order: 9,
        settings: { showBankDetails: true, style: 'boxed' }
    },
    {
        id: 'inv_signoff',
        type: 'terms_signoff',
        title: 'Terms of Business',
        visible: true,
        order: 10,
        settings: { showCustomerSignature: false, showTechnicianSignature: false, style: 'minimal' }
    },
    {
        id: 'inv_footer',
        type: 'footer_legal',
        title: 'Legal & Company Registration',
        visible: true,
        order: 11,
        settings: { style: 'minimal' }
    }
];

const DEFAULT_ESTIMATE_BLOCKS: DocumentBlockConfig[] = [
    { id: 'est_header', type: 'header_logo', title: 'Company Header', visible: true, order: 1, settings: { logoPosition: 'right', logoHeight: 65, showVatNumber: true, showCompanyNumber: true, style: 'minimal' } },
    { id: 'est_meta', type: 'document_meta', title: 'Estimate Reference', visible: true, order: 2, settings: { style: 'banner' } },
    { id: 'est_customer', type: 'customer_details', title: 'Prepared For', visible: true, order: 3, settings: { style: 'boxed', showCustomerName: true, showCompanyName: true, showCustomerAddress: true, showCustomerPhone: true, showCustomerEmail: true } },
    { id: 'est_vehicle', type: 'vehicle_details', title: 'Vehicle Details', visible: true, order: 4, settings: { style: 'boxed' } },
    { id: 'est_narrative', type: 'narrative_description', title: 'Scope of Estimated Work', visible: true, order: 5, settings: { style: 'card' } },
    { id: 'est_tasks', type: 'tasks_packages', title: 'Labour & Packages', visible: true, order: 6, settings: { showPrices: true, style: 'standard' } },
    { id: 'est_parts', type: 'parts_items', title: 'Estimated Parts & Materials', visible: true, order: 7, settings: { showPrices: true, showPartNumbers: true, style: 'standard' } },
    { id: 'est_totals', type: 'financial_totals', title: 'Estimate Totals', visible: true, order: 8, settings: { showVatBreakdown: true, style: 'highlight' } },
    { id: 'est_signoff', type: 'terms_signoff', title: 'Estimate Terms & Authorisation', visible: true, order: 9, settings: { showCustomerSignature: true, showTechnicianSignature: false, style: 'minimal' } },
    { id: 'est_footer', type: 'footer_legal', title: 'Legal Footer', visible: true, order: 10, settings: { style: 'minimal' } }
];

const DEFAULT_SOR_CONTRACT_BLOCKS: DocumentBlockConfig[] = [
    { id: 'sor_header', type: 'header_logo', title: 'Company Header', visible: true, order: 1, settings: { logoPosition: 'right', logoHeight: 65, showVatNumber: true, showCompanyNumber: true, style: 'minimal' } },
    { id: 'sor_meta', type: 'document_meta', title: 'Sale or Return Reference', visible: true, order: 2, settings: { style: 'banner' } },
    { id: 'sor_customer', type: 'customer_details', title: 'Vehicle Owner Details', visible: true, order: 3, settings: { style: 'boxed', showCustomerName: true, showCompanyName: true, showCustomerAddress: true, showCustomerPhone: true, showCustomerEmail: true } },
    { id: 'sor_vehicle', type: 'vehicle_details', title: 'Consigned Vehicle Details', visible: true, order: 4, settings: { style: 'boxed' } },
    { id: 'sor_financials', type: 'financial_totals', title: 'Agreed Financial Terms (List & Return Price)', visible: true, order: 5, settings: { showVatBreakdown: false, style: 'highlight' } },
    { id: 'sor_excess', type: 'excess_liability', title: 'Insurance & SORN Notice', visible: true, order: 6, settings: { style: 'card', customNarrativeText: 'While your vehicle is in our care, it is comprehensively insured under our Motor Trade policy. You may wish to inform your insurer and declare SORN with the DVLA.' } },
    { id: 'sor_signoff', type: 'terms_signoff', title: 'SOR Terms, Conditions & Signatures', visible: true, order: 7, settings: { showCustomerSignature: true, showTechnicianSignature: true, style: 'standard' } },
    { id: 'sor_footer', type: 'footer_legal', title: 'Legal Footer', visible: true, order: 8, settings: { style: 'minimal' } }
];

const DEFAULT_TEST_RIDE_WAIVER_BLOCKS: DocumentBlockConfig[] = [
    { id: 'trw_header', type: 'header_logo', title: 'Company Header', visible: true, order: 1, settings: { logoPosition: 'right', logoHeight: 65, showVatNumber: true, showCompanyNumber: true, style: 'minimal' } },
    { id: 'trw_meta', type: 'document_meta', title: 'Test Drive / Ride Reference', visible: true, order: 2, settings: { style: 'banner' } },
    { id: 'trw_customer', type: 'customer_details', title: 'Driver / Rider Details', visible: true, order: 3, settings: { style: 'boxed', showCustomerName: true, showCompanyName: false, showCustomerAddress: true, showCustomerPhone: true, showCustomerEmail: true } },
    { id: 'trw_licence', type: 'driver_licence', title: 'Licence & DVLA Verification', visible: true, order: 4, settings: { style: 'boxed' } },
    { id: 'trw_vehicle', type: 'vehicle_details', title: 'Demonstration Vehicle / Motorcycle', visible: true, order: 5, settings: { style: 'boxed' } },
    { id: 'trw_excess', type: 'excess_liability', title: 'Insurance Excess & Damage Liability', visible: true, order: 6, settings: { style: 'highlight', customNarrativeText: 'By signing this agreement, the driver/rider accepts full financial liability for any accidental damage, theft, or loss up to the stated insurance excess, plus uninsured damage or penalty fees.' } },
    { id: 'trw_signoff', type: 'terms_signoff', title: 'Waiver Terms & E-Signature', visible: true, order: 7, settings: { showCustomerSignature: true, showTechnicianSignature: true, style: 'standard' } },
    { id: 'trw_footer', type: 'footer_legal', title: 'Legal Footer', visible: true, order: 8, settings: { style: 'minimal' } }
];

const DEFAULT_STORAGE_AGREEMENT_BLOCKS: DocumentBlockConfig[] = [
    { id: 'str_header', type: 'header_logo', title: 'Company Header', visible: true, order: 1, settings: { logoPosition: 'right', logoHeight: 65, showVatNumber: true, showCompanyNumber: true, style: 'minimal' } },
    { id: 'str_meta', type: 'document_meta', title: 'Storage Contract Reference', visible: true, order: 2, settings: { style: 'banner' } },
    { id: 'str_customer', type: 'customer_details', title: 'Vehicle Owner Details', visible: true, order: 3, settings: { style: 'boxed', showCustomerName: true, showCompanyName: true, showCustomerAddress: true, showCustomerPhone: true, showCustomerEmail: true } },
    { id: 'str_vehicle', type: 'vehicle_details', title: 'Stored Vehicle Details', visible: true, order: 4, settings: { style: 'boxed' } },
    { id: 'str_inspection', type: 'inspection_summary', title: 'Check-In Condition & Storage Care', visible: true, order: 5, settings: { style: 'card' } },
    { id: 'str_excess', type: 'excess_liability', title: 'Storage Insurance, Battery Care & Access Notice', visible: true, order: 6, settings: { style: 'highlight', customNarrativeText: 'Vehicles are stored indoors in a monitored facility. Minimum 48 hours notice is required prior to collection.' } },
    { id: 'str_signoff', type: 'terms_signoff', title: 'Storage Terms & Signatures', visible: true, order: 7, settings: { showCustomerSignature: true, showTechnicianSignature: true, style: 'standard' } },
    { id: 'str_footer', type: 'footer_legal', title: 'Legal Footer', visible: true, order: 8, settings: { style: 'minimal' } }
];

const DEFAULT_COURTESY_CAR_BLOCKS: DocumentBlockConfig[] = [
    { id: 'ccv_header', type: 'header_logo', title: 'Company Header', visible: true, order: 1, settings: { logoPosition: 'right', logoHeight: 65, showVatNumber: true, showCompanyNumber: true, style: 'minimal' } },
    { id: 'ccv_meta', type: 'document_meta', title: 'Courtesy Loan Reference', visible: true, order: 2, settings: { style: 'banner' } },
    { id: 'ccv_customer', type: 'customer_details', title: 'Borrower Details', visible: true, order: 3, settings: { style: 'boxed', showCustomerName: true, showCompanyName: true, showCustomerAddress: true, showCustomerPhone: true, showCustomerEmail: true } },
    { id: 'ccv_licence', type: 'driver_licence', title: 'Driver Licence & Verification', visible: true, order: 4, settings: { style: 'boxed' } },
    { id: 'ccv_vehicle', type: 'vehicle_details', title: 'Courtesy Vehicle Details', visible: true, order: 5, settings: { style: 'boxed' } },
    { id: 'ccv_excess', type: 'excess_liability', title: 'Insurance Excess, Fuel & Penalty Liability', visible: true, order: 6, settings: { style: 'highlight', customNarrativeText: 'Vehicle must be returned with the same fuel level. Hirer is responsible for all parking, speeding, toll, and congestion charges plus insurance excess.' } },
    { id: 'ccv_signoff', type: 'terms_signoff', title: 'Loan Terms & Signatures', visible: true, order: 7, settings: { showCustomerSignature: true, showTechnicianSignature: true, style: 'standard' } },
    { id: 'ccv_footer', type: 'footer_legal', title: 'Legal Footer', visible: true, order: 8, settings: { style: 'minimal' } }
];

const DEFAULT_RENTAL_AGREEMENT_BLOCKS: DocumentBlockConfig[] = [
    { id: 'rnt_header', type: 'header_logo', title: 'Company Header', visible: true, order: 1, settings: { logoPosition: 'right', logoHeight: 65, showVatNumber: true, showCompanyNumber: true, style: 'minimal' } },
    { id: 'rnt_meta', type: 'document_meta', title: 'Rental Agreement Reference', visible: true, order: 2, settings: { style: 'banner' } },
    { id: 'rnt_customer', type: 'customer_details', title: 'Hirer Details', visible: true, order: 3, settings: { style: 'boxed', showCustomerName: true, showCompanyName: true, showCustomerAddress: true, showCustomerPhone: true, showCustomerEmail: true } },
    { id: 'rnt_licence', type: 'driver_licence', title: 'Hirer Licence & DVLA Check', visible: true, order: 4, settings: { style: 'boxed' } },
    { id: 'rnt_vehicle', type: 'vehicle_details', title: 'Rental Vehicle Details', visible: true, order: 5, settings: { style: 'boxed' } },
    { id: 'rnt_totals', type: 'financial_totals', title: 'Hire Charges & Security Deposit', visible: true, order: 6, settings: { showVatBreakdown: true, style: 'highlight' } },
    { id: 'rnt_excess', type: 'excess_liability', title: 'Damage Excess & Mileage Terms', visible: true, order: 7, settings: { style: 'card', customNarrativeText: 'The hirer accepts responsibility for the agreed insurance excess, fuel replenishment, and any traffic or toll penalties incurred during the hire period.' } },
    { id: 'rnt_signoff', type: 'terms_signoff', title: 'Rental Terms & Signatures', visible: true, order: 8, settings: { showCustomerSignature: true, showTechnicianSignature: true, style: 'standard' } },
    { id: 'rnt_footer', type: 'footer_legal', title: 'Legal Footer', visible: true, order: 9, settings: { style: 'minimal' } }
];

export const getDefaultJobCardBlocks = (): DocumentBlockConfig[] => JSON.parse(JSON.stringify(DEFAULT_JOB_CARD_BLOCKS));
export const getDefaultInvoiceBlocks = (): DocumentBlockConfig[] => JSON.parse(JSON.stringify(DEFAULT_INVOICE_BLOCKS));

export const getDefaultBlocksForDocType = (docType: ConfigurableDocumentType): DocumentBlockConfig[] => {
    switch (docType) {
        case 'job_card': return getDefaultJobCardBlocks();
        case 'invoice': return getDefaultInvoiceBlocks();
        case 'estimate': return JSON.parse(JSON.stringify(DEFAULT_ESTIMATE_BLOCKS));
        case 'sor_contract': return JSON.parse(JSON.stringify(DEFAULT_SOR_CONTRACT_BLOCKS));
        case 'test_ride_waiver': return JSON.parse(JSON.stringify(DEFAULT_TEST_RIDE_WAIVER_BLOCKS));
        case 'storage_agreement': return JSON.parse(JSON.stringify(DEFAULT_STORAGE_AGREEMENT_BLOCKS));
        case 'courtesy_car': return JSON.parse(JSON.stringify(DEFAULT_COURTESY_CAR_BLOCKS));
        case 'rental_agreement': return JSON.parse(JSON.stringify(DEFAULT_RENTAL_AGREEMENT_BLOCKS));
        default: return getDefaultJobCardBlocks();
    }
};

export const PRESET_TEMPLATES: Record<string, { name: string; documentType: 'job_card' | 'invoice'; description: string; blocks: DocumentBlockConfig[] }> = {
    'workshop_standard_job': {
        name: 'Modern Workshop Job Card (Recommended)',
        documentType: 'job_card',
        description: 'Clean layout with customer instructions, tasks, parts, time logs, and quality sign-off.',
        blocks: getDefaultJobCardBlocks()
    },
    'technician_focused_job': {
        name: 'Technician Work Order (Checklists & Inspections)',
        documentType: 'job_card',
        description: 'Emphasizes vehicle inspection diagrams, safety checklist items, and technician punch sign-offs without financial prices.',
        blocks: getDefaultJobCardBlocks().map(b => {
            if (b.type === 'inspection_summary') return { ...b, order: 4 };
            if (b.type === 'narrative_description') return { ...b, order: 5 };
            return b;
        }).sort((a, b) => a.order - b.order)
    },
    'invoice_standard': {
        name: 'Modern Itemized Invoice (Recommended)',
        documentType: 'invoice',
        description: 'Professional invoice layout with separate labour and parts sections, VAT breakdown table, and bank transfer details.',
        blocks: getDefaultInvoiceBlocks()
    },
    'invoice_executive': {
        name: 'Executive Clean Invoice',
        documentType: 'invoice',
        description: 'High-contrast header, prominent vehicle badge, streamlined totals summary, and clean bank remittance block.',
        blocks: getDefaultInvoiceBlocks().map(b => {
            if (b.type === 'header_logo') return { ...b, settings: { ...b.settings, logoPosition: 'left', logoHeight: 80 } };
            return b;
        })
    }
};

export interface ContainerStyleResult {
    wrapperClass: string;
    headerClass: string;
    titleClass: string;
    bodyClass: string;
    accentClass: string;
}

export interface ColorThemeDefinition {
    id: string;
    label: string;
    primary: string;
    primaryDark: string;
    border: string;
    bgTint: string;
    text: string;
    headerBg: string;
    headerText: string;
    badgeBg: string;
    badgeText: string;
}

export const COLOR_PALETTES: Record<string, ColorThemeDefinition> = {
    indigo: {
        id: 'indigo',
        label: 'Royal Indigo',
        primary: '#4f46e5',
        primaryDark: '#3730a3',
        border: '#c7d2fe',
        bgTint: '#f5f7ff',
        text: '#312e81',
        headerBg: '#4338ca',
        headerText: '#ffffff',
        badgeBg: '#e0e7ff',
        badgeText: '#3730a3'
    },
    blue: {
        id: 'blue',
        label: 'Classic Blue',
        primary: '#2563eb',
        primaryDark: '#1d4ed8',
        border: '#bfdbfe',
        bgTint: '#f0f7ff',
        text: '#1e3a8a',
        headerBg: '#1d4ed8',
        headerText: '#ffffff',
        badgeBg: '#dbeafe',
        badgeText: '#1e40af'
    },
    sky: {
        id: 'sky',
        label: 'Sky Blue',
        primary: '#0284c7',
        primaryDark: '#0369a1',
        border: '#bae6fd',
        bgTint: '#f0f9ff',
        text: '#0c4a6e',
        headerBg: '#0284c7',
        headerText: '#ffffff',
        badgeBg: '#e0f2fe',
        badgeText: '#0369a1'
    },
    slate: {
        id: 'slate',
        label: 'Charcoal Slate',
        primary: '#475569',
        primaryDark: '#334155',
        border: '#cbd5e1',
        bgTint: '#f8fafc',
        text: '#0f172a',
        headerBg: '#334155',
        headerText: '#ffffff',
        badgeBg: '#f1f5f9',
        badgeText: '#334155'
    },
    dark: {
        id: 'dark',
        label: 'Midnight Steel',
        primary: '#0f172a',
        primaryDark: '#020617',
        border: '#334155',
        bgTint: '#0f172a',
        text: '#f8fafc',
        headerBg: '#020617',
        headerText: '#ffffff',
        badgeBg: '#1e293b',
        badgeText: '#f8fafc'
    },
    emerald: {
        id: 'emerald',
        label: 'Emerald Green',
        primary: '#059669',
        primaryDark: '#047857',
        border: '#a7f3d0',
        bgTint: '#f0fdf4',
        text: '#064e3b',
        headerBg: '#047857',
        headerText: '#ffffff',
        badgeBg: '#d1fae5',
        badgeText: '#065f46'
    },
    amber: {
        id: 'amber',
        label: 'Amber Gold',
        primary: '#d97706',
        primaryDark: '#b45309',
        border: '#fde68a',
        bgTint: '#fffbeb',
        text: '#78350f',
        headerBg: '#b45309',
        headerText: '#ffffff',
        badgeBg: '#fef3c7',
        badgeText: '#92400e'
    },
    rose: {
        id: 'rose',
        label: 'Crimson Rose',
        primary: '#e11d48',
        primaryDark: '#be123c',
        border: '#fecdd3',
        bgTint: '#fff1f2',
        text: '#881337',
        headerBg: '#be123c',
        headerText: '#ffffff',
        badgeBg: '#ffe4e6',
        badgeText: '#9f1239'
    },
    purple: {
        id: 'purple',
        label: 'Deep Purple',
        primary: '#7c3aed',
        primaryDark: '#6d28d9',
        border: '#ddd6fe',
        bgTint: '#faf5ff',
        text: '#4c1d95',
        headerBg: '#6d28d9',
        headerText: '#ffffff',
        badgeBg: '#ede9fe',
        badgeText: '#5b21b6'
    },
    teal: {
        id: 'teal',
        label: 'Teal Cyan',
        primary: '#0d9488',
        primaryDark: '#0f766e',
        border: '#99f6e4',
        bgTint: '#f0fdfa',
        text: '#134e4a',
        headerBg: '#0f766e',
        headerText: '#ffffff',
        badgeBg: '#ccfbf1',
        badgeText: '#115e59'
    },
};

export const TEXT_COLOR_PALETTES: Record<string, { id: string; label: string; text: string; subtext: string; bg: string }> = {
    default: { id: 'default', label: 'Theme / Auto', text: '#0f172a', subtext: '#64748b', bg: 'bg-slate-900 text-white' },
    dark: { id: 'dark', label: 'Dark Charcoal', text: '#020617', subtext: '#475569', bg: 'bg-black text-white' },
    white: { id: 'white', label: 'Pure White', text: '#ffffff', subtext: '#e2e8f0', bg: 'bg-white text-black border border-slate-300' },
    slate: { id: 'slate', label: 'Slate Gray', text: '#334155', subtext: '#64748b', bg: 'bg-slate-600 text-white' },
    indigo: { id: 'indigo', label: 'Royal Indigo', text: '#312e81', subtext: '#4338ca', bg: 'bg-indigo-700 text-white' },
    blue: { id: 'blue', label: 'Classic Blue', text: '#1e3a8a', subtext: '#1d4ed8', bg: 'bg-blue-700 text-white' },
    emerald: { id: 'emerald', label: 'Emerald Green', text: '#064e3b', subtext: '#047857', bg: 'bg-emerald-700 text-white' },
    amber: { id: 'amber', label: 'Amber Gold', text: '#78350f', subtext: '#b45309', bg: 'bg-amber-700 text-white' },
    rose: { id: 'rose', label: 'Crimson Rose', text: '#881337', subtext: '#be123c', bg: 'bg-rose-700 text-white' },
    purple: { id: 'purple', label: 'Deep Purple', text: '#4c1d95', subtext: '#6d28d9', bg: 'bg-purple-700 text-white' },
};

export interface ContainerStyleResult {
    wrapperClass: string;
    headerClass: string;
    titleClass: string;
    bodyClass: string;
    accentClass: string;
    wrapperStyle: React.CSSProperties;
    headerStyle: React.CSSProperties;
    titleStyle: React.CSSProperties;
    textStyle: React.CSSProperties;
    subtextStyle: React.CSSProperties;
    borderStyle?: React.CSSProperties;
}

export const getContainerStyleClasses = (
    style: string = 'standard',
    color: string = 'default',
    entityAccent: string = 'indigo',
    textColor: string = 'default'
): ContainerStyleResult => {
    // Map color to palette
    const cleanColor = (color && color !== 'default') ? color.toLowerCase() : (entityAccent || 'indigo').toLowerCase();
    const c = COLOR_PALETTES[cleanColor] || COLOR_PALETTES['indigo'];

    // Determine text and subtext colors
    let resolvedText = '#0f172a';
    let resolvedSubtext = '#64748b';

    if (textColor && textColor !== 'default') {
        const textDef = TEXT_COLOR_PALETTES[textColor.toLowerCase()];
        if (textDef) {
            resolvedText = textDef.text;
            resolvedSubtext = textDef.subtext;
        }
    } else if (cleanColor === 'dark' && style === 'highlight') {
        resolvedText = '#ffffff';
        resolvedSubtext = '#cbd5e1';
    }

    const textStyle: React.CSSProperties = { color: resolvedText };
    const subtextStyle: React.CSSProperties = { color: resolvedSubtext };

    switch (style) {
        case 'boxed':
            return {
                wrapperClass: 'rounded-lg overflow-hidden shadow-2xs transition-all',
                headerClass: 'px-3.5 py-2 flex items-center justify-between border-b',
                titleClass: 'text-[11px] font-black uppercase tracking-wider',
                bodyClass: 'p-3.5 space-y-2',
                accentClass: '',
                wrapperStyle: {
                    border: `1.5px solid ${c.border}`,
                    backgroundColor: '#ffffff',
                },
                headerStyle: {
                    borderBottom: `1px solid ${c.border}`,
                    backgroundColor: c.bgTint,
                },
                titleStyle: {
                    color: c.text,
                },
                textStyle,
                subtextStyle
            };
        case 'highlight':
            return {
                wrapperClass: 'rounded-lg overflow-hidden shadow-2xs transition-all',
                headerClass: 'px-3.5 py-2 flex items-center justify-between border-b',
                titleClass: 'text-[11px] font-black uppercase tracking-wider',
                bodyClass: 'p-3.5 space-y-2',
                accentClass: '',
                wrapperStyle: {
                    border: `1.5px solid ${c.border}`,
                    backgroundColor: c.bgTint,
                },
                headerStyle: {
                    borderBottom: `1px solid ${c.border}`,
                    backgroundColor: 'rgba(255, 255, 255, 0.6)',
                },
                titleStyle: {
                    color: c.text,
                },
                textStyle,
                subtextStyle
            };
        case 'card':
            return {
                wrapperClass: 'rounded-lg overflow-hidden shadow-xs transition-all',
                headerClass: 'px-3.5 py-2 flex items-center justify-between border-b',
                titleClass: 'text-[11px] font-black uppercase tracking-wider',
                bodyClass: 'p-3.5 space-y-2',
                accentClass: '',
                wrapperStyle: {
                    border: '1px solid #e2e8f0',
                    borderLeft: `5px solid ${c.primary}`,
                    backgroundColor: '#ffffff',
                },
                headerStyle: {
                    borderBottom: '1px solid #f1f5f9',
                    backgroundColor: '#ffffff',
                },
                titleStyle: {
                    color: c.primary,
                },
                textStyle,
                subtextStyle
            };
        case 'banner':
            return {
                wrapperClass: 'rounded-lg overflow-hidden shadow-xs transition-all',
                headerClass: 'px-3.5 py-2 flex items-center justify-between',
                titleClass: 'text-[11px] font-black uppercase tracking-wider',
                bodyClass: 'p-3.5 space-y-2',
                accentClass: '',
                wrapperStyle: {
                    border: `1.5px solid ${c.primary}`,
                    backgroundColor: '#ffffff',
                },
                headerStyle: {
                    backgroundColor: c.primary,
                    color: '#ffffff',
                },
                titleStyle: {
                    color: '#ffffff',
                },
                textStyle,
                subtextStyle
            };
        case 'minimal':
            return {
                wrapperClass: 'py-2 bg-transparent space-y-1.5 transition-all',
                headerClass: 'pb-1 flex items-center justify-between border-b',
                titleClass: 'text-[11px] font-black uppercase tracking-wider',
                bodyClass: 'space-y-1 pt-1',
                accentClass: '',
                wrapperStyle: {
                    borderBottom: `2px solid ${c.border}`,
                    backgroundColor: 'transparent',
                },
                headerStyle: {
                    borderBottom: `1px solid ${c.border}`,
                    backgroundColor: 'transparent',
                },
                titleStyle: {
                    color: c.primary,
                },
                textStyle,
                subtextStyle
            };
        case 'standard':
        default:
            return {
                wrapperClass: 'rounded-lg p-3.5 space-y-2 transition-all',
                headerClass: 'pb-1.5 flex items-center justify-between border-b',
                titleClass: 'text-[10px] font-bold uppercase tracking-wider',
                bodyClass: 'space-y-1.5',
                accentClass: '',
                wrapperStyle: {
                    border: `1px solid ${c.border}`,
                    backgroundColor: c.bgTint,
                },
                headerStyle: {
                    borderBottom: `1px solid ${c.border}`,
                },
                titleStyle: {
                    color: c.text,
                },
                textStyle,
                subtextStyle
            };
    }
};
