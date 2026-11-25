import { Model, Types } from 'mongoose';
import { TreatmentEntryDocument, TreatmentEntryStatus } from '../dental-records/treatment-entry.schema';

export interface UnbilledTotal {
    patientId: Types.ObjectId;
    /** Done chart entries not on a live invoice. */
    count: number;
    /** Major units: the entry's own price less the plan's discount, else the catalogue price. */
    amount: number;
    oldest: Date;
}

/**
 * F16: done work not billed yet, per patient — what reception still has to
 * invoice. Priced the way the invoice form prices a line.
 */
export async function unbilledTotals(
    entryModel: Model<TreatmentEntryDocument>,
    clinicId: Types.ObjectId,
    patientIds?: Types.ObjectId[],
): Promise<UnbilledTotal[]> {
    return entryModel.aggregate<UnbilledTotal>([
        {
            $match: {
                clinicId,
                status: TreatmentEntryStatus.DONE,
                voidedAt: null,
                invoiceId: null,
                ...(patientIds ? { patientId: { $in: patientIds } } : {}),
            },
        },
        { $lookup: { from: 'treatments', localField: 'treatmentId', foreignField: '_id', as: 'catalogue', pipeline: [{ $project: { price: 1 } }] } },
        {
            $project: {
                patientId: 1,
                date: 1,
                // F17: × quantity (one unit per tooth).
                value: {
                    $multiply: [
                        { $ifNull: ['$quantity', 1] },
                        {
                            $cond: [
                                { $isNumber: '$cost' },
                                { $multiply: ['$cost', { $subtract: [1, { $divide: [{ $ifNull: ['$discount', 0] }, 100] }] }] },
                                { $ifNull: [{ $first: '$catalogue.price.amount' }, 0] },
                            ],
                        },
                    ],
                },
            },
        },
        { $group: { _id: '$patientId', count: { $sum: 1 }, amount: { $sum: '$value' }, oldest: { $min: '$date' } } },
        { $project: { _id: 0, patientId: '$_id', count: 1, amount: { $round: ['$amount', 2] }, oldest: 1 } },
    ]);
}
