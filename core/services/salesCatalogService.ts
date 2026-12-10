import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../config/firebaseConfig';
import { getItem, setItem } from '../db';
import { SaleVehicle, SalesCatalogModel, Vehicle } from '../../types';

const CATALOG_STORAGE_KEY = 'brooks_sales_catalog';

export const getSalesCatalog = async (): Promise<SalesCatalogModel[]> => {
    try {
        const items = await getItem<SalesCatalogModel[]>(CATALOG_STORAGE_KEY);
        return (Array.isArray(items) ? items : []).sort((a, b) =>
            `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`)
        );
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
    await setItem(CATALOG_STORAGE_KEY, next);
    return next.sort((a, b) => `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`));
};

export const deleteSalesCatalogModel = async (
    id: string
): Promise<SalesCatalogModel[]> => {
    const existing = await getSalesCatalog();
    const next = existing.filter(m => m.id !== id);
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
    if (c.includes('red') || c.includes('rosso') || c.includes('crimson') || c.includes('carmine') || c.includes('guards')) return '#dc2626';
    if (c.includes('black') || c.includes('nero') || c.includes('obsidian') || c.includes('stealth') || c.includes('jet')) return '#1e293b';
    if (c.includes('white') || c.includes('bianco') || c.includes('carrara') || c.includes('pearl') || c.includes('glacier')) return '#e2e8f0';
    if (c.includes('silver') || c.includes('rhodium') || c.includes('titanium')) return '#94a3b8';
    if (c.includes('grey') || c.includes('gray') || c.includes('agate') || c.includes('chalk') || c.includes('crayon') || c.includes('nardo')) return '#64748b';
    if (c.includes('blue') || c.includes('gentian') || c.includes('sapphire') || c.includes('miami') || c.includes('shark')) return '#2563eb';
    if (c.includes('green') || c.includes('emerald') || c.includes('british') || c.includes('python') || c.includes('mamba')) return '#16a34a';
    if (c.includes('yellow') || c.includes('giallo') || c.includes('racing yellow')) return '#eab308';
    if (c.includes('orange') || c.includes('lava') || c.includes('papaya')) return '#ea580c';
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
