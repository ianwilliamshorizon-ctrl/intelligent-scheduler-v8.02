import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import Papa from 'papaparse';
import { storage } from '../config/firebaseConfig';
import { getItem, setItem } from '../db';
import { SaleVehicle, SalesCatalogModel, Vehicle } from '../../types';

const CATALOG_STORAGE_KEY = 'sales_model_catalog';

export const getSalesCatalog = async (): Promise<SalesCatalogModel[]> => {
    try {
        const localRaw = localStorage.getItem(CATALOG_STORAGE_KEY);
        if (localRaw) {
            const parsed = JSON.parse(localRaw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed.sort((a, b) => `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`));
            }
        }
        const items = await getItem<SalesCatalogModel[]>(CATALOG_STORAGE_KEY);
        if (Array.isArray(items) && items.length > 0) {
            try { localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(items)); } catch {}
            return items.sort((a, b) => `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`));
        }
        return [];
    } catch {
        return [];
    }
};

export const upsertSalesCatalogModel = async (
    model: SalesCatalogModel
): Promise<SalesCatalogModel[]> => {
    const existing = await getSalesCatalog();
    const idx = existing.findIndex(m => m.id === model.id);
    const next = idx >= 0
        ? existing.map(m => (m.id === model.id ? model : m))
        : [model, ...existing];
    try { localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(next)); } catch {}
    await setItem(CATALOG_STORAGE_KEY, next);
    return next.sort((a, b) => `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`));
};

export const deleteSalesCatalogModel = async (
    id: string
): Promise<SalesCatalogModel[]> => {
    const existing = await getSalesCatalog();
    const next = existing.filter(m => m.id !== id);
    try { localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(next)); } catch {}
    await setItem(CATALOG_STORAGE_KEY, next);
    return next;
};

const readFileAsCompressedDataUrl = (file: File, maxWidth = 1000, quality = 0.8): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, maxWidth / Math.max(img.width, img.height, 1));
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve(String(reader.result));
                    return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = () => resolve(String(reader.result));
            img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
    });
};

export const uploadSalesImage = async (
    folder: string,
    file: File
): Promise<{ url: string; storagePath?: string }> => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${folder}/${Date.now()}_${safeName}`;
    try {
        const storageRef = ref(storage, storagePath);
        await uploadBytes(storageRef, file);
        const url = await getDownloadURL(storageRef);
        return { url, storagePath };
    } catch {
        // Fallback to compressed data URL if storage bucket rules/offline block upload
        const url = await readFileAsCompressedDataUrl(file);
        return { url };
    }
};

export const getColourHexFromName = (colourName?: string): string => {
    const c = (colourName || '').trim().toLowerCase();
    if (!c) return '#475569';
    if (c.includes('aqua') || c.includes('teal')) return '#0d9488';
    if (c.includes('glacier') || c.includes('ice')) return '#38bdf8';
    if (c.includes('celestial')) return '#64748b';
    if (c.includes('sinopia') || c.includes('orange') || c.includes('lava') || c.includes('papaya')) return '#ea580c';
    if (c.includes('verona') || c.includes('green') || c.includes('emerald') || c.includes('british') || c.includes('python') || c.includes('mamba')) return '#15803d';
    if (c.includes('trophy') || c.includes('silver') || c.includes('rhodium') || c.includes('titanium')) return '#94a3b8';
    if (c.includes('carbon')) return '#27272a';
    if (c.includes('red') || c.includes('rosso') || c.includes('crimson') || c.includes('carmine') || c.includes('guards')) return '#dc2626';
    if (c.includes('black') || c.includes('nero') || c.includes('obsidian') || c.includes('stealth') || c.includes('jet') || c.includes('matrix')) return '#18181b';
    if (c.includes('white') || c.includes('bianco') || c.includes('carrara') || c.includes('pearl')) return '#e2e8f0';
    if (c.includes('grey') || c.includes('gray') || c.includes('agate') || c.includes('chalk') || c.includes('crayon') || c.includes('nardo')) return '#64748b';
    if (c.includes('blue') || c.includes('gentian') || c.includes('sapphire') || c.includes('miami') || c.includes('shark')) return '#2563eb';
    if (c.includes('yellow') || c.includes('giallo') || c.includes('racing yellow')) return '#eab308';
    if (c.includes('gold') || c.includes('bronze') || c.includes('copper')) return '#ca8a04';
    if (c.includes('purple') || c.includes('violet') || c.includes('amethyst')) return '#7c3aed';
    return '#4f46e5';
};

export interface ResolvedSaleVehicleVisual {
    imageUrl?: string;
    tintHex: string;
    colourLabel: string;
    source: 'vehicle' | 'catalog-colour' | 'catalog-default' | 'silhouette';
}

export const resolveSaleVehicleVisual = (
    saleVehicle: SaleVehicle,
    vehicle: Vehicle | undefined,
    catalog: SalesCatalogModel[]
): ResolvedSaleVehicleVisual => {
    const colourLabel = (saleVehicle.selectedColour || vehicle?.colour || '').trim();
    const tintHex = getColourHexFromName(colourLabel);

    // 1. Direct photo uploaded on the stock card / sale vehicle
    const directUrl =
        saleVehicle.heroImageUrl ||
        saleVehicle.images?.[0];
    if (directUrl) {
        return { imageUrl: directUrl, tintHex, colourLabel, source: 'vehicle' };
    }

    // 2. Match in Managed Sales Model Catalogue
    const makeLower = (vehicle?.make || saleVehicle.make || '').trim().toLowerCase();
    const modelLower = (vehicle?.model || saleVehicle.model || '').trim().toLowerCase();
    const colourLower = colourLabel.toLowerCase();

    const matchedModel =
        (saleVehicle.catalogModelId ? catalog.find(m => m.id === saleVehicle.catalogModelId) : undefined) ||
        catalog.find(m => {
            const mMake = m.make.trim().toLowerCase();
            const mModel = m.model.trim().toLowerCase();
            return mMake === makeLower && (mModel === modelLower || modelLower.includes(mModel) || mModel.includes(modelLower));
        });

    if (matchedModel) {
        if (colourLower) {
            const exactVariant = matchedModel.colourVariants.find(v => {
                const vName = v.colourName.trim().toLowerCase();
                return v.imageUrl && (vName === colourLower || colourLower.includes(vName) || vName.includes(colourLower));
            });
            if (exactVariant?.imageUrl) {
                return {
                    imageUrl: exactVariant.imageUrl,
                    tintHex: exactVariant.hexColor || tintHex,
                    colourLabel: exactVariant.colourName || colourLabel,
                    source: 'catalog-colour',
                };
            }
        }
        if (matchedModel.defaultImageUrl) {
            return {
                imageUrl: matchedModel.defaultImageUrl,
                tintHex,
                colourLabel,
                source: 'catalog-default',
            };
        }
        const firstVariantImg = matchedModel.colourVariants.find(v => v.imageUrl);
        if (firstVariantImg?.imageUrl) {
            return {
                imageUrl: firstVariantImg.imageUrl,
                tintHex: firstVariantImg.hexColor || tintHex,
                colourLabel: colourLabel || firstVariantImg.colourName,
                source: 'catalog-default',
            };
        }
    }

    // 3. Colour-tinted silhouette fallback
    return {
        imageUrl: undefined,
        tintHex,
        colourLabel,
        source: 'silhouette',
    };
};

export const importNorton2026Catalog = async (entityId?: string): Promise<SalesCatalogModel[]> => {
    const now = new Date().toISOString();
    const seed: SalesCatalogModel[] = [
        {
            id: 'norton_2026_atlas',
            entityId,
            assetCategory: 'motorcycle',
            make: 'Norton',
            model: 'Atlas',
            year: 2026,
            baseListPrice: 8250,
            basePurchasePrice: 7110,
            otrCharges: 150,
            defaultExcessAmount: 1000,
            defaultImageUrl: 'https://nortonresurgence.com/theme/img/cms/client/models/carousel-atlas-1.jpg',
            specSummary: '585cc DOHC parallel-twin (69 bhp), 8" TFT touchscreen, 6-axis IMU, quickshifter, KYB USD forks. Wholesale exc VAT from £5,775 (16% margin).',
            colourVariants: [
                { id: 'NMJ1190030GB0D', colourName: 'Matrix Black', hexColor: '#18181b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMJ1190030GBQN', colourName: 'Trophy Silver', hexColor: '#94a3b8', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMJ1190030GBNN', colourName: 'Sinopia Orange', hexColor: '#ea580c', priceDelta: 150, purchasePriceDelta: 126 },
                { id: 'NMJ1190030GBSL', colourName: 'Verona Green', hexColor: '#15803d', priceDelta: 150, purchasePriceDelta: 126 },
            ],
            options: [],
            updatedAt: now,
        },
        {
            id: 'norton_2026_atlas_apex',
            entityId,
            assetCategory: 'motorcycle',
            make: 'Norton',
            model: 'Atlas Apex',
            year: 2026,
            baseListPrice: 9450,
            basePurchasePrice: 8118,
            otrCharges: 150,
            defaultExcessAmount: 1000,
            defaultImageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/Atlas-Apex-Glacier-Blue-RHS-Transp.png',
            specSummary: '585cc DOHC parallel-twin (69 bhp) Apex trim, 8" TFT, 6-axis IMU, KYB suspension, adventure spec. Wholesale exc VAT £6,615 (16% margin).',
            colourVariants: [
                { id: 'NMJ1190040GBBN', colourName: 'Glacier Blue', hexColor: '#38bdf8', priceDelta: 0, purchasePriceDelta: 0, imageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/Atlas-Apex-Glacier-Blue-RHS-Transp.png' },
                { id: 'NMJ1190040GB0D', colourName: 'Matrix Black', hexColor: '#18181b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMJ1190040GBNN', colourName: 'Sinopia Orange', hexColor: '#ea580c', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMJ1190040GBSL', colourName: 'Verona Green', hexColor: '#15803d', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMJ1190040GBQN', colourName: 'Trophy Silver', hexColor: '#94a3b8', priceDelta: 0, purchasePriceDelta: 0 },
            ],
            options: [],
            updatedAt: now,
        },
        {
            id: 'norton_2026_manx_r',
            entityId,
            assetCategory: 'motorcycle',
            make: 'Norton',
            model: 'Manx R',
            year: 2026,
            baseListPrice: 20250,
            basePurchasePrice: 17190,
            otrCharges: 150,
            defaultExcessAmount: 1500,
            defaultImageUrl: 'https://cdn.shopify.com/s/files/1/0818/2939/6724/files/Manx_R.webp?v=1793600489',
            specSummary: '1,200cc V4 superbike (206 hp), cast aluminium wheels, Marzocchi suspension. Wholesale exc VAT from £14,175 (16% margin).',
            colourVariants: [
                { id: 'NMB1190040GBSN', colourName: 'Matrix Black', hexColor: '#18181b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190040GBQN', colourName: 'Trophy Silver', hexColor: '#94a3b8', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190040GBFN', colourName: 'Aqua Green', hexColor: '#0d9488', priceDelta: 500, purchasePriceDelta: 420, imageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/Manx-Aqua-Green-Transp-34.png' },
                { id: 'NMB1190040GBDN', colourName: 'Celestial Grey', hexColor: '#64748b', priceDelta: 500, purchasePriceDelta: 420 },
            ],
            options: [],
            updatedAt: now,
        },
        {
            id: 'norton_2026_manx_r_apex',
            entityId,
            assetCategory: 'motorcycle',
            make: 'Norton',
            model: 'Manx R Apex',
            year: 2026,
            baseListPrice: 24750,
            basePurchasePrice: 20970,
            otrCharges: 150,
            defaultExcessAmount: 2000,
            defaultImageUrl: 'https://cdn.shopify.com/s/files/1/0818/2939/6724/files/Manx_R.webp?v=1793600489',
            specSummary: '1,200cc V4 superbike (206 hp) Apex trim, forged aluminium wheels, electronic semi-active suspension. Wholesale exc VAT £17,325 (16% margin).',
            colourVariants: [
                { id: 'NMB1190030GBFN', colourName: 'Aqua Green', hexColor: '#0d9488', priceDelta: 0, purchasePriceDelta: 0, imageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/Manx-Aqua-Green-Transp-34.png' },
                { id: 'NMB1190030GBDN', colourName: 'Celestial Grey', hexColor: '#64748b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190030GBSN', colourName: 'Matrix Black', hexColor: '#18181b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190030GBQN', colourName: 'Trophy Silver', hexColor: '#94a3b8', priceDelta: 0, purchasePriceDelta: 0 },
            ],
            options: [],
            updatedAt: now,
        },
        {
            id: 'norton_2026_manx_r_signature',
            entityId,
            assetCategory: 'motorcycle',
            make: 'Norton',
            model: 'Manx R Signature',
            year: 2026,
            baseListPrice: 38750,
            basePurchasePrice: 32730,
            otrCharges: 150,
            defaultExcessAmount: 2500,
            defaultImageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/Manx-Carbon-1.png',
            specSummary: '1,200cc V4 superbike (206 hp) Signature flagship, Rotobox carbon-fibre wheels & carbon single-seat bodywork. Wholesale exc VAT from £27,125 (16% margin).',
            colourVariants: [
                { id: 'NMB1190010GBFN', colourName: 'Aqua Green', hexColor: '#0d9488', priceDelta: 0, purchasePriceDelta: 0, imageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/MANX_R-SIGNATURE-Aqua-Green.png' },
                { id: 'NMB1190010GBDN', colourName: 'Celestial Grey', hexColor: '#64748b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190010GB7P', colourName: 'Exposed Carbon', hexColor: '#27272a', priceDelta: 0, purchasePriceDelta: 0, imageUrl: 'https://www.seastarsuperbikes.co.uk/wp-content/uploads/2026/04/Manx-Carbon-1.png' },
                { id: 'NMB1190010GBSN', colourName: 'Matrix Black', hexColor: '#18181b', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190010GBQN', colourName: 'Trophy Silver', hexColor: '#94a3b8', priceDelta: 0, purchasePriceDelta: 0 },
                { id: 'NMB1190010GBBN', colourName: 'Glacier Blue', hexColor: '#38bdf8', priceDelta: 500, purchasePriceDelta: 420 },
            ],
            options: [],
            updatedAt: now,
        },
    ];

    const existing = await getSalesCatalog();
    const mergedMap = new Map(existing.map(item => [item.id, item]));
    seed.forEach(item => {
        const prev = mergedMap.get(item.id);
        if (prev) {
            // Preserve any uploaded photos on existing variants/default
            const prevVarMap = new Map(prev.colourVariants.map(v => [v.id, v]));
            mergedMap.set(item.id, {
                ...item,
                defaultImageUrl: prev.defaultImageUrl || item.defaultImageUrl,
                options: prev.options && prev.options.length > 0 ? prev.options : item.options,
                colourVariants: item.colourVariants.map(v => ({
                    ...v,
                    imageUrl: prevVarMap.get(v.id)?.imageUrl || v.imageUrl,
                    storagePath: prevVarMap.get(v.id)?.storagePath || v.storagePath,
                })),
            });
        } else {
            mergedMap.set(item.id, item);
        }
    });

    const next = Array.from(mergedMap.values()).sort((a, b) =>
        `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`)
    );
    try { localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(next)); } catch {}
    await setItem(CATALOG_STORAGE_KEY, next);
    return next;
};

export const exportSalesCatalogToCsv = (catalog: SalesCatalogModel[]): string => {
    const rows: Record<string, string | number>[] = [];

    catalog.forEach(model => {
        const variants = model.colourVariants && model.colourVariants.length > 0
            ? model.colourVariants
            : [{ id: `${model.id}_default`, colourName: '', hexColor: '', priceDelta: 0, purchasePriceDelta: 0, imageUrl: '' }];

        variants.forEach(v => {
            const listPrice = (model.baseListPrice || 0) + (v.priceDelta || 0);
            const purchasePrice = model.basePurchasePrice !== undefined
                ? (model.basePurchasePrice || 0) + (v.purchasePriceDelta || 0)
                : '';

            rows.push({
                ModelID: model.id,
                PartOrVariantID: v.id,
                Category: model.assetCategory,
                Make: model.make,
                Model: model.model,
                Year: model.year || '',
                Colour: v.colourName || '',
                HexColour: v.hexColor || '',
                DealerPurchasePrice: purchasePrice,
                ListPriceMSRP: listPrice,
                OTRCharges: model.otrCharges ?? 0,
                DefaultExcess: model.defaultExcessAmount ?? 1000,
                SpecSummary: model.specSummary || '',
                DefaultImageURL: model.defaultImageUrl || '',
                ColourImageURL: v.imageUrl || '',
            });
        });
    });

    return Papa.unparse(rows);
};

export const importSalesCatalogFromCsv = async (
    csvText: string,
    entityId?: string
): Promise<{ catalog: SalesCatalogModel[]; importedModels: number; importedVariants: number }> => {
    const parsed = Papa.parse(csvText, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h: string) => h.trim(),
    }) as { data: Record<string, string>[] };

    const rows = parsed.data || [];
    if (rows.length === 0) {
        throw new Error('CSV file contains no rows.');
    }

    const existing = await getSalesCatalog();
    const existingById = new Map(existing.map(m => [m.id, m]));
    const existingByName = new Map(existing.map(m => [`${m.make.toLowerCase()}__${m.model.toLowerCase()}`, m]));

    type TempRow = {
        modelId: string;
        variantId: string;
        category: 'car' | 'motorcycle';
        make: string;
        model: string;
        year?: number;
        colourName: string;
        hexColor?: string;
        purchasePrice?: number;
        listPrice: number;
        otrCharges?: number;
        defaultExcess?: number;
        specSummary?: string;
        defaultImageUrl?: string;
        colourImageUrl?: string;
    };

    const grouped = new Map<string, TempRow[]>();

    rows.forEach((raw, idx) => {
        const make = (raw.Make || raw.make || '').trim();
        const model = (raw.Model || raw.model || '').trim();
        if (!make || !model) return;

        const rawId = (raw.ModelID || raw.modelId || '').trim();
        const matchedExisting = (rawId ? existingById.get(rawId) : undefined) || existingByName.get(`${make.toLowerCase()}__${model.toLowerCase()}`);
        const modelId = rawId || matchedExisting?.id || `cat_${make.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${model.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

        const listPrice = parseFloat(String(raw.ListPriceMSRP || raw.ListPrice || raw.listPrice || '0').replace(/[£,]/g, '')) || 0;
        const purchaseRaw = String(raw.DealerPurchasePrice || raw.PurchasePrice || raw.purchasePrice || '').replace(/[£,]/g, '').trim();
        const purchasePrice = purchaseRaw !== '' && !isNaN(Number(purchaseRaw)) ? Number(purchaseRaw) : undefined;
        const otrRaw = String(raw.OTRCharges || raw.otrCharges || '').replace(/[£,]/g, '').trim();
        const otrCharges = otrRaw !== '' && !isNaN(Number(otrRaw)) ? Number(otrRaw) : undefined;
        const excessRaw = String(raw.DefaultExcess || raw.defaultExcess || '').replace(/[£,]/g, '').trim();
        const defaultExcess = excessRaw !== '' && !isNaN(Number(excessRaw)) ? Number(excessRaw) : undefined;
        const yearRaw = String(raw.Year || raw.year || '').trim();
        const year = yearRaw && !isNaN(Number(yearRaw)) ? Number(yearRaw) : undefined;
        const catRaw = (raw.Category || raw.category || '').trim().toLowerCase();
        const category: 'car' | 'motorcycle' = catRaw === 'car' ? 'car' : 'motorcycle';
        const colourName = (raw.Colour || raw.Color || raw.colour || '').trim();
        const variantId = (raw.PartOrVariantID || raw.PartID || raw.variantId || '').trim() || `${modelId}_v${idx}`;

        const entry: TempRow = {
            modelId,
            variantId,
            category,
            make,
            model,
            year,
            colourName,
            hexColor: (raw.HexColour || raw.HexColor || raw.hexColor || '').trim() || (colourName ? getColourHexFromName(colourName) : undefined),
            purchasePrice,
            listPrice,
            otrCharges,
            defaultExcess,
            specSummary: (raw.SpecSummary || raw.specSummary || '').trim() || undefined,
            defaultImageUrl: (raw.DefaultImageURL || raw.defaultImageUrl || '').trim() || undefined,
            colourImageUrl: (raw.ColourImageURL || raw.ColorImageURL || raw.colourImageUrl || '').trim() || undefined,
        };

        const arr = grouped.get(modelId) || [];
        arr.push(entry);
        grouped.set(modelId, arr);
    });

    const now = new Date().toISOString();
    let importedVariants = 0;

    grouped.forEach((groupRows, modelId) => {
        const first = groupRows[0];
        const prev = existingById.get(modelId);
        const prevVarMap = new Map((prev?.colourVariants || []).map(v => [v.id, v]));

        const baseListPrice = Math.min(...groupRows.map(r => r.listPrice));
        const purchaseValues = groupRows.map(r => r.purchasePrice).filter((p): p is number => p !== undefined);
        const basePurchasePrice = purchaseValues.length > 0 ? Math.min(...purchaseValues) : prev?.basePurchasePrice;

        const colourVariants = groupRows
            .filter(r => r.colourName)
            .map(r => {
                importedVariants += 1;
                const prevVar = prevVarMap.get(r.variantId);
                return {
                    id: r.variantId,
                    colourName: r.colourName,
                    hexColor: r.hexColor || prevVar?.hexColor || getColourHexFromName(r.colourName),
                    priceDelta: Math.round((r.listPrice - baseListPrice) * 100) / 100,
                    purchasePriceDelta: r.purchasePrice !== undefined && basePurchasePrice !== undefined
                        ? Math.round((r.purchasePrice - basePurchasePrice) * 100) / 100
                        : prevVar?.purchasePriceDelta,
                    imageUrl: r.colourImageUrl || prevVar?.imageUrl,
                    storagePath: prevVar?.storagePath,
                };
            });

        const updatedModel: SalesCatalogModel = {
            id: modelId,
            entityId: prev?.entityId || entityId,
            assetCategory: first.category,
            make: first.make,
            model: first.model,
            year: first.year ?? prev?.year,
            baseListPrice,
            basePurchasePrice,
            otrCharges: first.otrCharges ?? prev?.otrCharges,
            defaultExcessAmount: first.defaultExcess ?? prev?.defaultExcessAmount,
            specSummary: first.specSummary ?? prev?.specSummary,
            defaultImageUrl: first.defaultImageUrl || prev?.defaultImageUrl,
            colourVariants,
            options: prev?.options || [],
            updatedAt: now,
        };

        existingById.set(modelId, updatedModel);
    });

    const next = Array.from(existingById.values()).sort((a, b) =>
        `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`)
    );
    try { localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(next)); } catch {}
    await setItem(CATALOG_STORAGE_KEY, next);
    return { catalog: next, importedModels: grouped.size, importedVariants };
};
