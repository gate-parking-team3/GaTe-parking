import { ReservationModel } from "../parks/reservation.model.js";
import { VehicleModel } from "../vehicles/vehicle.model.js";

// What ties a user to other data. Accounts with records are disabled, never deleted,
// so bookings, history and audit entries keep pointing at a real person.
export interface UserUsage {
  hasRecords(userId: string): Promise<boolean>;
}

export const mongoUserUsage: UserUsage = {
  async hasRecords(userId) {
    const [vehicle, reservation] = await Promise.all([
      VehicleModel.exists({ userId }),
      ReservationModel.exists({ userId }),
    ]);
    return vehicle !== null || reservation !== null;
  },
};

export const noUserUsage: UserUsage = {
  async hasRecords() {
    return false;
  },
};
