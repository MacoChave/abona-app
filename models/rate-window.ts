import mongoose, { Schema, type Model } from "mongoose";

/** Intentos de una persona o enlace en una ventana de tiempo. MongoDB la borra al vencer. */
export interface RateWindowRecord {
  _id: string;
  count: number;
  expiresAt: Date;
}

const rateWindowSchema: Schema<RateWindowRecord> = new Schema<RateWindowRecord>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "ratewindows" },
);

rateWindowSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateWindowModel: Model<RateWindowRecord> =
  (mongoose.models.RateWindow as Model<RateWindowRecord> | undefined) ??
  mongoose.model<RateWindowRecord>("RateWindow", rateWindowSchema);
