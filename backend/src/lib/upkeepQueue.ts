import { activityService } from "../modules/activity/activity.service";
import { deletionService } from "../modules/stores/deletion.service";
import { domainService } from "../modules/stores/domain.service";
import { sweepQueue } from "./sweepQueue";

/** Slow housekeeping: shops whose owner asked for them to be deleted, activity older than a year, and shops' own domains. */
export const upkeepQueue = sweepQueue({
  name: process.env.UPKEEP_QUEUE_NAME ?? "upkeep",
  everyMs: 6 * 60 * 60 * 1000,
  run: async () => {
    await deletionService.run();
    await activityService.forgetOld();
    await domainService.sweep();
  },
});
