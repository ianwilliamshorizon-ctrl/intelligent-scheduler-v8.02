
import { EstimateLineItem, Purchase, NominalCodeRule, NominalCodeItemType, PurchaseOrderLineItem } from '../types';

function getLineItemType(item?: EstimateLineItem | PurchaseOrderLineItem | null): NominalCodeItemType {
    if (!item) return 'Purchase';
    const desc = `${(item as any).description || ''} ${(item as any).servicePackageName || ''}`.toLowerCase();
    if (/\bmot\b/i.test(desc) || /\bm\.o\.t\.?\b/i.test(desc)) return 'MOT';
    
    // Check for properties specific to EstimateLineItem (Sales side)
    if ('isCourtesyCar' in item && item.isCourtesyCar) return 'CourtesyCar';
    if ('isStorageCharge' in item && item.isStorageCharge) return 'Storage';
    
    // EstimateLineItems have 'isLabor'. PurchaseOrderLineItems do not.
    if ('isLabor' in item) {
        if (item.isLabor) return 'Labor';
        return 'Part'; // Sales Part
    }
    
    // If it doesn't have isLabor, it's a Purchase Order Line Item
    return 'Purchase';
}

/**
 * Assigns a nominal code to an item based on a set of rules.
 * @param item The invoice line item, purchase order line item, or purchase to categorize.
 * @param entityId The business entity ID for the transaction.
 * @param rules The list of all available nominal code rules.
 * @returns The ID of the matching nominal code, or null if no rule matches.
 */
export const assignNominalCode = (
    item: EstimateLineItem | Purchase | PurchaseOrderLineItem,
    entityId: string,
    rules: NominalCodeRule[],
    supplierName?: string // NEW: Optional supplier name for matching
): string | null => {
    if (!item) return null;
    if ((item as any).nominalCodeId) return (item as any).nominalCodeId;

    const rawDescription = 'name' in item
        ? (item as any).name
        : ((item as any).description ?? (item as any).notes ?? '');
    const extraSearchText = [
        rawDescription,
        (item as any).partNumber,
        (item as any).servicePackageName,
    ].filter(Boolean).join(' ');
    const isMotDesc = /\bmot\b/i.test(extraSearchText) || /\bm\.o\.t\.?\b/i.test(extraSearchText);
    const fallbackItemType: NominalCodeItemType = 'name' in item || !('isLabor' in item)
        ? 'Purchase'
        : (item as EstimateLineItem).isLabor
            ? 'Labor'
            : 'Part';
    const itemType: NominalCodeItemType = isMotDesc ? 'MOT' : ('name' in item ? 'Purchase' : getLineItemType(item as EstimateLineItem | PurchaseOrderLineItem));

    const candidateTypes: NominalCodeItemType[] = itemType === 'MOT' && fallbackItemType !== 'MOT'
        ? ['MOT', fallbackItemType]
        : [itemType];

    const lowercasedDescription = String(extraSearchText || '').toLowerCase().trim();
    const lowercasedSupplier = String(supplierName || '').toLowerCase().trim();
    const normalizedEntityId = String(entityId || '').toLowerCase().trim();

    const parseKeywords = (raw: unknown): string[] => {
        if (!raw) return [];
        const list = Array.isArray(raw) ? raw : String(raw).split(/[,;\n]+/);
        return list.map(k => String(k).toLowerCase().trim()).filter(Boolean);
    };

    for (const candidateType of candidateTypes) {
        const normalizedItemType = String(candidateType || '').toLowerCase().trim();

        // 1. Filter rules that could possibly match (case-insensitive)
        const relevantRules = (rules || []).filter(rule => {
            const ruleEntity = String(rule.entityId || '').toLowerCase().trim();
            const ruleType = String(rule.itemType || '').toLowerCase().trim();
            return (ruleEntity === 'all' || ruleEntity === normalizedEntityId) && ruleType === normalizedItemType;
        });

        // 2. Sort by priority, highest first
        relevantRules.sort((a, b) => (b.priority || 0) - (a.priority || 0));

        // 3. Find the first rule that matches
        for (const rule of relevantRules) {
            const keywords = parseKeywords(rule.keywords);
            const excludeKeywords = parseKeywords(rule.excludeKeywords);
            const supplierKeywords = parseKeywords(rule.supplierKeywords);

            let matches = keywords.length === 0 && supplierKeywords.length === 0; // If no conditions, it's a catch-all

            // Check for keyword matches (Description)
            if (keywords.length > 0) {
                if (keywords.some(keyword => lowercasedDescription.includes(keyword))) {
                    matches = true;
                } else {
                    matches = false;
                }
            }

            // Check for supplier keyword matches (Special logic: if rule has supplier keywords, it MUST match the supplier)
            if (supplierKeywords.length > 0) {
                if (supplierKeywords.some(keyword => lowercasedSupplier.includes(keyword))) {
                    matches = matches || keywords.length === 0; // If no description keywords, this is enough
                } else {
                    matches = false; // Supplier didn't match, so this rule is out
                }
            }

            // Check for exclusion keyword matches (Description)
            if (matches && excludeKeywords.length > 0) {
                if (excludeKeywords.some(keyword => lowercasedDescription.includes(keyword))) {
                    matches = false; // Excluded, so this rule doesn't match
                }
            }

            if (matches) {
                return rule.nominalCodeId; // Found the highest priority match
            }
        }
    }

    return null; // No rule found
};
