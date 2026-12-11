import React, { useState, useEffect, useMemo } from 'react';
import { BusinessEntity, Customer, Vehicle } from '../types';
import { toast } from 'react-toastify';
import { User, Car, Save, Search, Loader2, UserCheck, Check, AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { formatDate } from '../core/utils/dateUtils';
import { generateCustomerId } from '../core/utils/customerUtils';
import { getWheelbaseAlertInfo } from '../core/utils/vehicleUtils';
import { formatTitleCase } from '../core/utils/formatUtils';
import { lookupVehicleByVRM } from '../services/vehicleLookupService';
import { lookupAddressByPostcode } from '../services/postcodeLookupService';
import SearchableSelect from './SearchableSelect';

interface AddNewVehicleFormProps {
    initialRegistration: string;
    initialCustomerId?: string | null;
    initialUnregistered?: boolean;
    defaultVehicleType?: string;
    defaultOwnerEntity?: BusinessEntity | null;
    onSave: (customer: Customer, vehicle: Vehicle) => void;
    onCancel: () => void;
    customers: Customer[];
    vehicles: Vehicle[];
    saveButtonText?: string;
}

const FormInput = ({ label, ...props }: any) => (
    <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
        <input className="w-full p-2 border border-gray-300 rounded-lg bg-white disabled:cursor-not-allowed disabled:bg-gray-200" {...props} />
    </div>
);

const FormSelect = ({ label, children, ...props }: any) => (
     <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
        <select className="w-full p-2 border border-gray-300 rounded-lg" {...props}>{children}</select>
    </div>
);

const AddNewVehicleForm: React.FC<AddNewVehicleFormProps> = ({ 
    initialRegistration, 
    initialCustomerId = null,
    initialUnregistered = false,
    defaultVehicleType = 'Car',
    defaultOwnerEntity = null,
    onSave, 
    onCancel, 
    customers, 
    vehicles, 
    saveButtonText = "Save & Continue" 
}) => {
    const [isUnregistered, setIsUnregistered] = useState(Boolean(initialUnregistered));
    const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(() => {
        if (initialCustomerId) return initialCustomerId;
        if (initialUnregistered && defaultOwnerEntity) {
            const entityCustId = `cust_entity_${defaultOwnerEntity.id}`;
            const existing = customers.find(c =>
                c.id === entityCustId ||
                (c.companyName || '').trim().toLowerCase() === (defaultOwnerEntity.name || '').trim().toLowerCase()
            );
            if (existing) return existing.id;
        }
        return null;
    });
    const [customerData, setCustomerData] = useState(() => {
        const useEntityOwner = Boolean(initialUnregistered && defaultOwnerEntity);
        return {
            title: '',
            forename: useEntityOwner ? (defaultOwnerEntity?.name || '') : '',
            surname: useEntityOwner ? 'Stock' : '',
            phone: useEntityOwner ? (defaultOwnerEntity?.phone || '') : '',
            mobile: '',
            email: useEntityOwner ? (defaultOwnerEntity?.email || '') : '',
            addressLine1: useEntityOwner ? (defaultOwnerEntity?.addressLine1 || '') : '',
            addressLine2: useEntityOwner ? (defaultOwnerEntity?.addressLine2 || '') : '',
            city: useEntityOwner ? (defaultOwnerEntity?.city || '') : '',
            county: '',
            postcode: useEntityOwner ? (defaultOwnerEntity?.postcode || '') : '',
            category: useEntityOwner ? 'Trade' : 'Retail',
            isCashCustomer: false,
            marketingConsent: false,
            isBusinessCustomer: useEntityOwner,
            companyName: useEntityOwner ? (defaultOwnerEntity?.name || '') : '',
            serviceReminderConsent: true,
            communicationPreference: 'Email',
        };
    });
    const [vehicleData, setVehicleData] = useState({
        id: '' as string | undefined,
        registration: (initialRegistration || '').toUpperCase(),
        make: '',
        model: '',
        type: defaultVehicleType || 'Car',
        vin: '',
        wheelbaseType: '',
        nextServiceDate: '',
        nextMotDate: '',
        taxDueDate: '',
        taxStatus: '',
        winterCheckDate: '',
        fleetNumber: '',
        manufactureDate: '',
        transmissionType: 'Manual',
        engineCapacity: '',
        fuelType: '',
        colour: '',
    });
    const [isLookingUp, setIsLookingUp] = useState(false);
    const [lookupError, setLookupError] = useState('');
    const [isLookingUpAddress, setIsLookingUpAddress] = useState(false);
    const [addressLookupError, setAddressLookupError] = useState('');
    const [duplicateVehicle, setDuplicateVehicle] = useState<Vehicle | null>(null);
    const [showDuplicatePrompt, setShowDuplicatePrompt] = useState(false);

    // Real-time normalized VRM database lookup
    const cleanReg = useMemo(() => {
        return (vehicleData.registration || '').toUpperCase().replace(/\s/g, '');
    }, [vehicleData.registration]);

    const liveMatchedVehicle = useMemo(() => {
        if (!cleanReg || cleanReg.length < 2) return null;
        return vehicles.find(v => v && String(v.registration || '').toUpperCase().replace(/\s/g, '') === cleanReg) || null;
    }, [cleanReg, vehicles]);

    const liveMatchedOwner = useMemo(() => {
        if (!liveMatchedVehicle?.customerId) return null;
        return customers.find(c => c && c.id === liveMatchedVehicle.customerId) || null;
    }, [liveMatchedVehicle, customers]);

    // Real-time live customer duplicate & match detection
    const liveCustomerMatches = useMemo(() => {
        if (selectedCustomerId) return []; // Already linked to an existing customer
        
        const cleanPhone = String(customerData.phone || '').replace(/\D/g, '');
        const cleanMobile = String(customerData.mobile || '').replace(/\D/g, '');
        const cleanEmail = String(customerData.email || '').trim().toLowerCase();
        const forename = String(customerData.forename || '').trim().toLowerCase();
        const surname = String(customerData.surname || '').trim().toLowerCase();
        const company = String(customerData.companyName || '').trim().toLowerCase();

        if (!cleanPhone && !cleanMobile && cleanEmail.length < 4 && (!forename || !surname) && company.length < 3) {
            return [];
        }

        return customers.filter(c => {
            if (!c) return false;
            // Check email match
            const cEmail = String(c.email || '').trim().toLowerCase();
            if (cleanEmail.length >= 4 && cEmail && cEmail === cleanEmail) {
                return true;
            }
            // Check phone / mobile match (7+ digits)
            const cPhone = String(c.phone || '').replace(/\D/g, '');
            const cMobile = String(c.mobile || '').replace(/\D/g, '');
            if (cleanPhone.length >= 7 && (cPhone.includes(cleanPhone) || (cPhone.length >= 7 && cleanPhone.includes(cPhone)))) return true;
            if (cleanPhone.length >= 7 && (cMobile.includes(cleanPhone) || (cMobile.length >= 7 && cleanPhone.includes(cMobile)))) return true;
            if (cleanMobile.length >= 7 && (cMobile.includes(cleanMobile) || (cMobile.length >= 7 && cleanMobile.includes(cMobile)))) return true;
            if (cleanMobile.length >= 7 && (cPhone.includes(cleanMobile) || (cPhone.length >= 7 && cleanPhone.includes(cPhone)))) return true;

            // Check full name match
            if (forename.length >= 2 && surname.length >= 2) {
                const cForename = String(c.forename || '').trim().toLowerCase();
                const cSurname = String(c.surname || '').trim().toLowerCase();
                if (cForename === forename && cSurname === surname) return true;
            }

            // Check company match
            if (company.length >= 3 && c.companyName) {
                const cCompany = String(c.companyName || '').trim().toLowerCase();
                if (cCompany === company || (company.length >= 4 && cCompany.includes(company))) return true;
            }

            return false;
        }).slice(0, 3);
    }, [customerData, selectedCustomerId, customers]);

    useEffect(() => {
        if (selectedCustomerId) {
            const customer = customers.find(c => c.id === selectedCustomerId);
            if (customer) {
                setCustomerData({
                    title: customer.title || '',
                    forename: customer.forename,
                    surname: customer.surname,
                    phone: customer.phone || '',
                    mobile: customer.mobile || '',
                    email: customer.email || '',
                    addressLine1: customer.addressLine1 || '',
                    addressLine2: customer.addressLine2 || '',
                    city: customer.city || '',
                    county: customer.county || '',
                    postcode: customer.postcode || '',
                    category: customer.category || 'Retail',
                    isCashCustomer: customer.isCashCustomer || false,
                    marketingConsent: customer.marketingConsent || false,
                    isBusinessCustomer: customer.isBusinessCustomer || !!customer.companyName,
                    companyName: customer.companyName || '',
                    serviceReminderConsent: customer.serviceReminderConsent ?? true,
                    communicationPreference: customer.communicationPreference || 'Email',
                });
            }
        } else {
            // Reset form if no customer is selected
            setCustomerData({
                title: '', forename: '', surname: '', phone: '', mobile: '', email: '',
                addressLine1: '', addressLine2: '', city: '', county: '', postcode: '',
                category: 'Retail', isCashCustomer: false, marketingConsent: false,
                isBusinessCustomer: false, companyName: '', serviceReminderConsent: true,
                communicationPreference: 'Email',
            });
        }
    }, [selectedCustomerId, customers]);

    const handleCustomerChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        if (type === 'checkbox') {
             setCustomerData(prev => ({ ...prev, [name]: (e.target as HTMLInputElement).checked }));
        } else {
            const val = name === 'postcode' ? value.toUpperCase() : value;
            setCustomerData(prev => ({ ...prev, [name]: val }));
        }
    };

    const handleVehicleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setVehicleData(prev => ({ ...prev, [name]: name === 'registration' ? value.toUpperCase() : value }));
    };

    const handleApplyExistingVehicle = (v: Vehicle, linkOwner: boolean = true) => {
        setVehicleData(prev => ({
            ...prev,
            id: v.id,
            registration: v.registration,
            make: v.make || prev.make,
            model: v.model || prev.model,
            type: v.type || prev.type,
            vin: v.vin || prev.vin,
            wheelbaseType: v.wheelbaseType || prev.wheelbaseType,
            nextServiceDate: v.nextServiceDate || prev.nextServiceDate,
            nextMotDate: v.nextMotDate || prev.nextMotDate,
            taxDueDate: v.taxDueDate || prev.taxDueDate,
            taxStatus: v.taxStatus || prev.taxStatus,
            winterCheckDate: v.winterCheckDate || prev.winterCheckDate,
            fleetNumber: v.fleetNumber || prev.fleetNumber,
            manufactureDate: v.manufactureDate || prev.manufactureDate,
            transmissionType: v.transmissionType || prev.transmissionType,
            engineCapacity: v.cc ? v.cc.toString() : prev.engineCapacity,
            fuelType: v.fuelType || prev.fuelType,
            colour: v.colour || prev.colour,
        }));
        
        if (linkOwner && v.customerId) {
            setSelectedCustomerId(v.customerId);
        }
        setShowDuplicatePrompt(false);
    };

    const handleApplyExistingCustomer = (c: Customer) => {
        setSelectedCustomerId(c.id);
    };

    const handleLookup = async (lookupValue: string) => {
        if (!lookupValue) {
            setLookupError('Please enter a registration or VIN to look up.');
            return;
        }

        const cleanVrm = lookupValue.trim().toUpperCase().replace(/\s/g, '');
        const existing = vehicles.find(v => v.registration.toUpperCase().replace(/\s/g, '') === cleanVrm);
        
        if (existing) {
            setDuplicateVehicle(existing);
            handleApplyExistingVehicle(existing, true);
            return;
        }

        await performLookup(lookupValue);
    };

    const performLookup = async (lookupValue: string, existingId?: string) => {
        setIsLookingUp(true);
        setLookupError('');
        try {
            const details = await lookupVehicleByVRM(lookupValue);
            setVehicleData(prev => ({
                ...prev,
                id: existingId || prev.id,
                make: formatTitleCase(details.make || prev.make || ''),
                model: formatTitleCase(details.model || prev.model || ''),
                colour: details.colour || prev.colour,
                fuelType: details.fuelType || prev.fuelType,
                engineCapacity: details.cc ? details.cc.toString() : prev.engineCapacity,
                wheelbaseType: details.wheelbaseType || prev.wheelbaseType,
                nextMotDate: details.nextMotDate || prev.nextMotDate,
                taxDueDate: details.taxDueDate || prev.taxDueDate,
                taxStatus: details.taxStatus || prev.taxStatus,
                vin: details.vin || prev.vin,
                manufactureDate: details.manufactureDate || prev.manufactureDate,
                transmissionType: (details.transmissionType as any) || prev.transmissionType
            }));

            if (existingId) {
                const existingV = vehicles.find(v => v.id === existingId);
                if (existingV) {
                    setSelectedCustomerId(existingV.customerId);
                }
            }
        } catch (error: any) {
            setLookupError(error.message);
        } finally {
            setIsLookingUp(false);
        }
    };

    useEffect(() => {
        if (initialRegistration) {
            const clean = initialRegistration.trim().toUpperCase().replace(/\s/g, '');
            if (clean) {
                const existing = vehicles.find(v => v.registration.toUpperCase().replace(/\s/g, '') === clean);
                if (existing) {
                    setDuplicateVehicle(existing);
                    handleApplyExistingVehicle(existing, !initialCustomerId);
                } else {
                    performLookup(clean);
                }
            }
        }
    }, [initialRegistration]);

    const handleUseExisting = () => {
        if (duplicateVehicle) {
            handleApplyExistingVehicle(duplicateVehicle, true);
            // Also refresh from API to get latest MOT/VIN
            performLookup(duplicateVehicle.registration, duplicateVehicle.id);
        }
        setShowDuplicatePrompt(false);
    };

    const handleAddNewWithSameReg = () => {
        setShowDuplicatePrompt(false);
        performLookup(vehicleData.registration);
    };
    
    const handleAddressLookup = async () => {
        if (!customerData.postcode) {
            setAddressLookupError('Please enter a postcode to look up.');
            return;
        }
        setIsLookingUpAddress(true);
        setAddressLookupError('');
        try {
            const results = await lookupAddressByPostcode(customerData.postcode);
            if (results && results.length > 0) {
                const details = results[0]; // Pick the first match
                setCustomerData(prev => ({
                    ...prev,
                    addressLine1: details.summaryAddress || details.street || '',
                    addressLine2: details.locality || '',
                    city: details.postTown || '',
                }));
            } else {
                setAddressLookupError('No addresses found for this postcode.');
            }
        } catch (error: any) {
            setAddressLookupError(error.message);
        } finally {
            setIsLookingUpAddress(false);
        }
    };


    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        
        if ((!isUnregistered && !vehicleData.registration.trim()) || !vehicleData.make.trim() || !vehicleData.model.trim()) {
            toast.error(isUnregistered
                ? "Please fill in Make and Model (and VIN if available)."
                : "Please fill in all vehicle details (Registration, Make, Model).");
            return;
        }

        let customerToSave: Customer;

        if (selectedCustomerId) {
            customerToSave = customers.find(c => c.id === selectedCustomerId)!;
        } else {
             if (customerData.isBusinessCustomer && !customerData.companyName) {
                toast.error("Company Name is required for business customers.");
                return;
            }
            if (!customerData.forename || !customerData.surname || (!customerData.phone && !customerData.mobile && !customerData.email)) {
                toast.error("Please enter the customer's forename, surname, and at least one contact method (Telephone, Mobile, or Email).");
                return;
            }

            const newId = generateCustomerId(customerData.surname, customers);
            customerToSave = { 
                id: newId, 
                isBusinessCustomer: customerData.isBusinessCustomer,
                companyName: customerData.companyName || undefined,
                title: customerData.title || undefined,
                forename: customerData.forename,
                surname: customerData.surname,
                phone: customerData.phone,
                mobile: customerData.mobile || undefined,
                email: customerData.email || undefined,
                addressLine1: customerData.addressLine1 || undefined,
                addressLine2: customerData.addressLine2 || undefined,
                city: customerData.city || undefined,
                county: customerData.county || undefined,
                postcode: customerData.postcode || undefined,
                category: customerData.category as 'Retail' | 'Trade',
                isCashCustomer: customerData.isCashCustomer,
                marketingConsent: customerData.marketingConsent,
                serviceReminderConsent: customerData.serviceReminderConsent,
                communicationPreference: customerData.communicationPreference as 'Email' | 'SMS' | 'WhatsApp' | 'None' | undefined,
                createdDate: formatDate(new Date()),
            };
        }

        const newVehicle: Vehicle = { 
            id: vehicleData.id || crypto.randomUUID(), 
            customerId: customerToSave.id, 
            registration: isUnregistered && !vehicleData.registration.trim()
                ? 'UNREG'
                : vehicleData.registration.toUpperCase().replace(/\s/g, ''), 
            make: formatTitleCase(vehicleData.make || ''), 
            model: formatTitleCase(vehicleData.model || ''),
            type: vehicleData.type,
            vin: vehicleData.vin || undefined,
            wheelbaseType: vehicleData.wheelbaseType || undefined,
            nextServiceDate: vehicleData.nextServiceDate || undefined,
            nextMotDate: vehicleData.nextMotDate || undefined,
            taxDueDate: vehicleData.taxDueDate || undefined,
            taxStatus: vehicleData.taxStatus || undefined,
            winterCheckDate: vehicleData.winterCheckDate || undefined,
            fleetNumber: vehicleData.fleetNumber || undefined,
            manufactureDate: vehicleData.manufactureDate || undefined,
            transmissionType: vehicleData.transmissionType as 'Automatic' | 'Manual' | 'Other',
            cc: vehicleData.engineCapacity ? parseInt(vehicleData.engineCapacity) : undefined,
            fuelType: vehicleData.fuelType || undefined,
            colour: vehicleData.colour || undefined,
        };

        onSave(customerToSave, newVehicle);
    };
    
    const customerOptions = [
        { value: "CREATE_NEW", label: "--- Create a new customer ---" },
        ...customers.map(c => ({
            value: c.id,
            label: `${c.forename} ${c.surname} ${c.companyName ? `(${c.companyName})` : ''} - ${c.postcode}`
        }))
    ];

    return (
        <div className="space-y-6 relative">
            {showDuplicatePrompt && (
                <div className="absolute inset-0 z-50 bg-white/95 flex flex-col items-center justify-center p-6 text-center rounded-xl shadow-xl border">
                    <Car size={48} className="text-amber-500 mb-4" />
                    <h3 className="text-xl font-bold text-gray-800 mb-2">Vehicle Already Exists</h3>
                    <p className="text-gray-600 mb-6 max-w-md">
                        A vehicle with registration <strong>{duplicateVehicle?.registration}</strong> is already on record for 
                        <strong> {customers.find(c => c.id === duplicateVehicle?.customerId)?.forename} {customers.find(c => c.id === duplicateVehicle?.customerId)?.surname}</strong>.
                    </p>
                    <div className="flex flex-col w-full gap-3">
                        <button 
                            onClick={handleUseExisting}
                            className="w-full py-3 bg-indigo-600 text-white font-bold rounded-lg hover:bg-indigo-700 shadow-md"
                        >
                            Update & Use Existing Record
                        </button>
                        <button 
                            onClick={() => setShowDuplicatePrompt(false)}
                            className="w-full py-2 text-sm text-gray-400 font-semibold hover:text-gray-600"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            <div className="p-4 border rounded-lg bg-gray-50">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold text-lg text-gray-800 flex items-center"><Car size={20} className="mr-2 text-indigo-600"/> Vehicle Details</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="relative">
                        <div className="flex items-center justify-between gap-2 mb-1">
                            <label className="block text-sm font-medium text-gray-700">
                                Registration / VRM{isUnregistered ? ' (Optional)' : '*'}
                            </label>
                            <label className="flex items-center gap-1 text-[11px] font-semibold text-indigo-700 cursor-pointer whitespace-nowrap">
                                <input
                                    type="checkbox"
                                    checked={isUnregistered}
                                    onChange={(e) => setIsUnregistered(e.target.checked)}
                                    className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
                                />
                                <span>No Reg Yet</span>
                            </label>
                        </div>
                        <div className="relative">
                            <input 
                                name="registration" 
                                value={vehicleData.registration} 
                                onChange={handleVehicleChange} 
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleLookup(vehicleData.registration);
                                    }
                                }}
                                placeholder={isUnregistered ? 'Leave blank or Stock #' : 'e.g. AB12 CDE'}
                                className="w-full p-2 border border-gray-300 rounded-lg font-bold uppercase tracking-wider pr-10"
                                required={!isUnregistered} 
                            />
                            <button
                                type="button"
                                onClick={() => handleLookup(vehicleData.registration)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-gray-200 text-gray-600 rounded-full hover:bg-gray-300 transition-colors disabled:opacity-50"
                                disabled={isLookingUp || !vehicleData.registration}
                                title="Look up vehicle specifications by VRM"
                            >
                                {isLookingUp ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                            </button>
                        </div>
                        {lookupError && <p className="text-sm text-red-600 mt-1">{lookupError}</p>}
                    </div>
                    <FormInput label="Make*" name="make" value={vehicleData.make} onChange={handleVehicleChange} required />
                    <FormInput label="Model*" name="model" value={vehicleData.model} onChange={handleVehicleChange} required />
                    <FormInput label="Type" name="type" value={vehicleData.type} onChange={handleVehicleChange} />
                    <FormInput label="Colour" name="colour" value={vehicleData.colour} onChange={handleVehicleChange} />
                    <FormInput label="Engine CC" name="engineCapacity" value={vehicleData.engineCapacity} onChange={handleVehicleChange} type="number"/>
                    <FormInput label="Fuel Type" name="fuelType" value={vehicleData.fuelType} onChange={handleVehicleChange} />
                    
                    <FormInput label="VIN" name="vin" value={vehicleData.vin} onChange={handleVehicleChange} />
                    <FormSelect label="Transmission" name="transmissionType" value={vehicleData.transmissionType} onChange={handleVehicleChange}>
                        <option>Manual</option>
                        <option>Automatic</option>
                        <option>Other</option>
                    </FormSelect>
                    
                    <div className="md:col-span-1">
                        <div className="flex items-center justify-between mb-1">
                            <label className="block text-sm font-medium text-gray-700">Wheelbase Type</label>
                            <div className="flex gap-1">
                                {['SWB', 'MWB', 'LWB', 'XLWB'].map((type) => (
                                    <button
                                        key={type}
                                        type="button"
                                        onClick={() => setVehicleData(p => ({ ...p, wheelbaseType: type }))}
                                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold transition-colors ${
                                            vehicleData.wheelbaseType?.toUpperCase() === type
                                                ? type === 'LWB' ? 'bg-amber-500 text-white' : type === 'XLWB' ? 'bg-rose-600 text-white' : type === 'MWB' ? 'bg-sky-600 text-white' : 'bg-slate-700 text-white'
                                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200'
                                        }`}
                                    >
                                        {type}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <input 
                            name="wheelbaseType" 
                            value={vehicleData.wheelbaseType} 
                            onChange={handleVehicleChange} 
                            placeholder="e.g. SWB, MWB, LWB, XLWB" 
                            className="w-full p-2 border border-gray-300 rounded-lg text-sm font-semibold"
                        />
                    </div>
                    
                     <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Next Service Due</label>
                        <input type="date" name="nextServiceDate" value={vehicleData.nextServiceDate} onChange={handleVehicleChange} className="w-full p-2 border border-gray-300 rounded-lg" />
                    </div>
                     <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Next MOT Due</label>
                        <input type="date" name="nextMotDate" value={vehicleData.nextMotDate} onChange={handleVehicleChange} className="w-full p-2 border border-gray-300 rounded-lg" />
                    </div>
                     <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="block text-sm font-medium text-gray-700">Tax Renewal Due</label>
                            {vehicleData.taxStatus && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    vehicleData.taxStatus.toLowerCase().includes('taxed') && !vehicleData.taxStatus.toLowerCase().includes('un')
                                        ? 'bg-green-100 text-green-800'
                                        : vehicleData.taxStatus.toLowerCase().includes('sorn')
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-red-100 text-red-800'
                                }`}>
                                    {vehicleData.taxStatus}
                                </span>
                            )}
                        </div>
                        <input type="date" name="taxDueDate" value={vehicleData.taxDueDate} onChange={handleVehicleChange} className="w-full p-2 border border-gray-300 rounded-lg" />
                    </div>
                     <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Winter Check Due</label>
                        <input type="date" name="winterCheckDate" value={vehicleData.winterCheckDate} onChange={handleVehicleChange} className="w-full p-2 border border-gray-300 rounded-lg" />
                    </div>
                     <FormInput label="Fleet Number" name="fleetNumber" value={vehicleData.fleetNumber} onChange={handleVehicleChange} />
                     <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Manufacture Date</label>
                        <input type="date" name="manufactureDate" value={vehicleData.manufactureDate} onChange={handleVehicleChange} className="w-full p-2 border border-gray-300 rounded-lg" />
                    </div>

                    {/* Live Existing Vehicle Match Alert */}
                    {liveMatchedVehicle && (
                        <div className="md:col-span-3 p-3.5 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-2 border-amber-300 rounded-xl shadow-sm animate-fade-in">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-mono font-black bg-yellow-400 text-black px-2 py-0.5 rounded border border-yellow-500 uppercase tracking-widest text-xs">
                                            {liveMatchedVehicle.registration}
                                        </span>
                                        <span className="font-bold text-amber-950 text-sm">
                                            {liveMatchedVehicle.make} {liveMatchedVehicle.model}
                                        </span>
                                        <span className="text-[10px] bg-amber-200 text-amber-900 font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider">
                                            Found in Database
                                        </span>
                                    </div>
                                    <div className="text-xs text-amber-900 leading-relaxed">
                                        Registered Owner: <strong className="font-bold text-amber-950">{liveMatchedOwner ? `${liveMatchedOwner.forename} ${liveMatchedOwner.surname}${liveMatchedOwner.companyName ? ` (${liveMatchedOwner.companyName})` : ''}` : 'Unassigned'}</strong>
                                        {liveMatchedOwner?.phone || liveMatchedOwner?.mobile ? ` • 📞 ${liveMatchedOwner.phone || liveMatchedOwner.mobile}` : ''}
                                        {liveMatchedOwner?.email ? ` • ✉️ ${liveMatchedOwner.email}` : ''}
                                        {liveMatchedOwner?.postcode ? ` • 📍 ${liveMatchedOwner.postcode}` : ''}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap shrink-0">
                                    {liveMatchedOwner && selectedCustomerId !== liveMatchedOwner.id && (
                                        <button
                                            type="button"
                                            onClick={() => handleApplyExistingVehicle(liveMatchedVehicle, true)}
                                            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                                        >
                                            <UserCheck size={14} />
                                            Link to Owner ({liveMatchedOwner.forename})
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => handleApplyExistingVehicle(liveMatchedVehicle, false)}
                                        className="px-3 py-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                                        title="Keep vehicle specs and assign to a different or new customer"
                                    >
                                        <ArrowRightLeft size={14} />
                                        Transfer Vehicle
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Wheelbase / Lift Restriction Alert */}
                    {(() => {
                        const wb = getWheelbaseAlertInfo(vehicleData.wheelbaseType);
                        if (!wb || !wb.isAlert) return null;
                        return (
                            <div className={`md:col-span-3 p-3 rounded-xl border flex items-center justify-between text-xs animate-fade-in ${wb.bannerClass}`}>
                                <div className="flex items-center gap-2">
                                    <span className="text-base">⚠️</span>
                                    <div>
                                        <span className="font-bold uppercase tracking-wider">
                                            {wb.fullLabel} Alert
                                        </span>
                                        <div className="text-[11px] font-medium opacity-90">
                                            {wb.warningMessage}
                                        </div>
                                    </div>
                                </div>
                                <span className={`font-mono font-bold px-2.5 py-1 rounded text-[10px] uppercase tracking-wider ${wb.badgeClass}`}>
                                    {wb.label}
                                </span>
                            </div>
                        );
                    })()}
                </div>
            </div>

            <div className="p-4 border rounded-lg bg-gray-50">
                <h3 className="font-semibold text-lg text-gray-800 flex items-center mb-4"><User size={20} className="mr-2 text-indigo-600"/> Customer Details</h3>
                
                <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Link to Existing Customer</label>
                     <SearchableSelect
                        options={customerOptions}
                        onSelect={(value) => {
                            if (value === 'CREATE_NEW') {
                                setSelectedCustomerId(null);
                                setCustomerData({
                                    title: '',
                                    forename: '',
                                    surname: '',
                                    email: '',
                                    phone: '',
                                    mobile: '',
                                    addressLine1: '',
                                    addressLine2: '',
                                    city: '',
                                    county: '',
                                    postcode: '',
                                    category: 'Retail',
                                    isCashCustomer: true,
                                    marketingConsent: false,
                                    isBusinessCustomer: false,
                                    companyName: '',
                                    serviceReminderConsent: true,
                                    communicationPreference: 'Email',
                                });
                            } else {
                                setSelectedCustomerId(value);
                                const existingCustomer = customers.find(c => c.id === value);
                                if (existingCustomer) {
                                    setCustomerData({
                                        title: existingCustomer.title || '',
                                        forename: existingCustomer.forename || '',
                                        surname: existingCustomer.surname || '',
                                        email: existingCustomer.email || '',
                                        phone: existingCustomer.phone || '',
                                        mobile: existingCustomer.mobile || '',
                                        addressLine1: existingCustomer.addressLine1 || '',
                                        addressLine2: existingCustomer.addressLine2 || '',
                                        city: existingCustomer.city || '',
                                        county: existingCustomer.county || '',
                                        postcode: existingCustomer.postcode || '',
                                        category: existingCustomer.category || 'Retail',
                                        isCashCustomer: existingCustomer.isCashCustomer ?? true,
                                        marketingConsent: existingCustomer.marketingConsent || false,
                                        isBusinessCustomer: !!existingCustomer.companyName,
                                        companyName: existingCustomer.companyName || '',
                                        serviceReminderConsent: existingCustomer.serviceReminderConsent ?? true,
                                        communicationPreference: existingCustomer.communicationPreference || 'Email',
                                    });
                                }
                            }
                        }}
                        defaultValue={selectedCustomerId || "CREATE_NEW"}
                        placeholder="Search for an existing customer..."
                    />
                </div>

                {/* Live Customer Match Suggestions */}
                {liveCustomerMatches.length > 0 && !selectedCustomerId && (
                    <div className="p-3.5 bg-indigo-50/90 border border-indigo-200 rounded-xl space-y-2 mb-4 animate-fade-in">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5 uppercase tracking-wider">
                                <UserCheck size={14} className="text-indigo-600" />
                                Matching Customer(s) Found in Database ({liveCustomerMatches.length})
                            </span>
                            <span className="text-[11px] text-indigo-700 font-medium">Click to use existing customer record</span>
                        </div>
                        <div className="space-y-2">
                            {liveCustomerMatches.map(c => {
                                const custVehicles = vehicles.filter(v => v.customerId === c.id);
                                return (
                                    <div key={c.id} className="p-2.5 bg-white border border-indigo-100 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
                                        <div className="space-y-0.5 text-xs text-gray-800">
                                            <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                                                {c.forename} {c.surname}
                                                {c.companyName && <span className="text-gray-500 font-normal">({c.companyName})</span>}
                                                {c.postcode && <span className="text-gray-400 font-mono text-[11px]">• {c.postcode}</span>}
                                            </div>
                                            <div className="text-[11px] text-gray-600 flex items-center gap-2 flex-wrap">
                                                {c.phone || c.mobile ? <span>📞 {c.phone || c.mobile}</span> : null}
                                                {c.email ? <span>✉️ {c.email}</span> : null}
                                            </div>
                                            {custVehicles.length > 0 && (
                                                <div className="flex items-center gap-1 flex-wrap pt-1">
                                                    <span className="text-[10px] uppercase font-bold text-gray-400">Vehicles:</span>
                                                    {custVehicles.map(v => (
                                                        <span key={v.id} className={`px-1.5 py-0.2 rounded font-mono font-bold text-[10px] border ${v.registration.toUpperCase().replace(/\s/g, '') === cleanReg ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-yellow-100 text-yellow-900 border-yellow-300'}`}>
                                                            {v.registration} {v.registration.toUpperCase().replace(/\s/g, '') === cleanReg ? '✓' : ''}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleApplyExistingCustomer(c)}
                                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-md shadow-xs transition flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                                        >
                                            <UserCheck size={13} /> Use This Customer
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {selectedCustomerId && vehicles.filter(v => v.customerId === selectedCustomerId).length > 0 && (
                    <div className="mb-4 p-3 border border-blue-100 rounded-lg bg-blue-50/50">
                        <label className="block text-xs font-bold text-blue-700 uppercase tracking-wider mb-2">
                            Use Customer's Existing Vehicle
                        </label>
                        <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                            {vehicles.filter(v => v.customerId === selectedCustomerId).map(v => {
                                const isCurrent = v.registration.toUpperCase().replace(/\s/g, '') === cleanReg;
                                return (
                                <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => {
                                        setVehicleData({
                                            id: v.id,
                                            registration: v.registration,
                                            make: v.make,
                                            model: v.model,
                                            type: v.type || 'Car',
                                            vin: v.vin || '',
                                            wheelbaseType: v.wheelbaseType || '',
                                            nextServiceDate: v.nextServiceDate || '',
                                            nextMotDate: v.nextMotDate || '',
                                            taxDueDate: v.taxDueDate || '',
                                            taxStatus: v.taxStatus || '',
                                            winterCheckDate: v.winterCheckDate || '',
                                            fleetNumber: v.fleetNumber || '',
                                            manufactureDate: v.manufactureDate || '',
                                            transmissionType: v.transmissionType || 'Manual',
                                            engineCapacity: v.cc ? v.cc.toString() : '',
                                            fuelType: v.fuelType || '',
                                            colour: v.colour || '',
                                        });
                                    }}
                                    className={`w-full text-left p-2 rounded border text-xs font-semibold flex justify-between items-center transition-colors animate-fade-in ${isCurrent ? 'bg-blue-100 border-blue-300 text-blue-900' : 'border-blue-200 bg-white hover:bg-blue-50 text-blue-800'}`}
                                >
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold tracking-wide">{v.registration}</span>
                                        <span className="text-gray-500 font-normal">{v.make} {v.model}</span>
                                    </div>
                                    {isCurrent && (
                                        <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded">
                                            ✓ Selected
                                        </span>
                                    )}
                                </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className={`grid grid-cols-1 md:grid-cols-3 gap-4 ${selectedCustomerId ? 'opacity-50 pointer-events-none' : ''}`}>
                    <div className="md:col-span-3">
                         <input type="checkbox" id="isBusinessCustomer" name="isBusinessCustomer" checked={customerData.isBusinessCustomer} onChange={handleCustomerChange} className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                         <label htmlFor="isBusinessCustomer" className="ml-2 text-sm font-medium text-gray-700">This is a business customer</label>
                    </div>
                    {customerData.isBusinessCustomer && (
                        <div className="md:col-span-3">
                            <FormInput label="Company Name*" name="companyName" value={customerData.companyName} onChange={handleCustomerChange} required/>
                        </div>
                    )}
                    <FormInput label="Title" name="title" value={customerData.title} onChange={handleCustomerChange} />
                    <FormInput label={customerData.isBusinessCustomer ? 'Contact Forename*' : 'Forename*'} name="forename" value={customerData.forename} onChange={handleCustomerChange} required/>
                    <FormInput label={customerData.isBusinessCustomer ? 'Contact Surname*' : 'Surname*'} name="surname" value={customerData.surname} onChange={handleCustomerChange} required/>

                    <FormInput label="Telephone" name="phone" value={customerData.phone} onChange={handleCustomerChange} />
                    <FormInput label="Mobile" name="mobile" value={customerData.mobile} onChange={handleCustomerChange} />
                    <FormInput label="Email" name="email" value={customerData.email} onChange={handleCustomerChange} type="email"/>

                     <div className="md:col-span-3">
                        <FormInput label="Address Line 1" name="addressLine1" value={customerData.addressLine1} onChange={handleCustomerChange} />
                    </div>
                     <div className="md:col-span-3">
                        <FormInput label="Address Line 2" name="addressLine2" value={customerData.addressLine2} onChange={handleCustomerChange} />
                    </div>
                     <FormInput label="City" name="city" value={customerData.city} onChange={handleCustomerChange} />
                    <FormInput label="County" name="county" value={customerData.county} onChange={handleCustomerChange} />

                    <div className="relative">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Postcode</label>
                        <div className="relative">
                            <input name="postcode" value={customerData.postcode} onChange={handleCustomerChange} className="w-full p-2 border border-gray-300 rounded-lg pr-10 uppercase font-bold tracking-wider" placeholder="e.g. SW1A 0AA"/>
                            <button
                                type="button"
                                onClick={handleAddressLookup}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-gray-200 text-gray-600 rounded-full hover:bg-gray-300 transition-colors disabled:opacity-50"
                                disabled={isLookingUpAddress || !customerData.postcode}
                                title="Look up address by Postcode"
                            >
                                {isLookingUpAddress ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                            </button>
                        </div>
                        {addressLookupError && <p className="text-sm text-red-600 mt-1">{addressLookupError}</p>}
                    </div>
                </div>
                
                 <div className={`mt-4 pt-4 border-t flex items-start justify-between ${selectedCustomerId ? 'opacity-50 pointer-events-none' : ''}`}>
                    <FormSelect label="Category" name="category" value={customerData.category} onChange={handleCustomerChange}>
                        <option>Retail</option>
                        <option>Trade</option>
                    </FormSelect>
                     <div className="md:col-span-3 mt-4 pt-4 border-t">
                        <h4 className="font-semibold text-gray-800 mb-2">Communication Preferences</h4>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Preferred Method</label>
                                <select name="communicationPreference" value={customerData.communicationPreference || 'None'} onChange={handleCustomerChange} className="w-full p-2 border rounded bg-white">
                                    <option value="None">None</option>
                                    <option value="Email">Email</option>
                                    <option value="WhatsApp">WhatsApp</option>
                                    <option value="SMS">SMS</option>
                                </select>
                            </div>
                            <div className="flex items-center pt-6">
                                <input type="checkbox" id="serviceReminderConsent" name="serviceReminderConsent" checked={customerData.serviceReminderConsent} onChange={handleCustomerChange} className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                                <label htmlFor="serviceReminderConsent" className="ml-2 text-sm text-gray-600">Agrees to service reminders.</label>
                            </div>
                            <div className="flex items-center pt-6">
                                <input type="checkbox" id="marketingConsent" name="marketingConsent" checked={customerData.marketingConsent} onChange={handleCustomerChange} className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                                <label htmlFor="marketingConsent" className="ml-2 text-sm text-gray-600">Agrees to marketing.</label>
                            </div>
                        </div>
                    </div>
                </div>

            </div>

             <div className="flex justify-end space-x-2 mt-6">
                <button type="button" onClick={onCancel} className="py-2 px-4 bg-gray-200 text-gray-800 font-semibold rounded-lg hover:bg-gray-300 transition">Cancel</button>
                <button type="button" onClick={handleSubmit} className="flex items-center py-2 px-4 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 transition">
                    <Save size={16} className="mr-2"/> {saveButtonText}
                </button>
            </div>
        </div>
    );
};

export default AddNewVehicleForm;
