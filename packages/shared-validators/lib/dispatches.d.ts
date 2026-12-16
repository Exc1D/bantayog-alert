import { z } from 'zod';
export declare const dispatchStatusSchema: z.ZodEnum<{
    pending: "pending";
    accepted: "accepted";
    declined: "declined";
    acknowledged: "acknowledged";
    en_route: "en_route";
    on_scene: "on_scene";
    resolved: "resolved";
    cancelled: "cancelled";
    timed_out: "timed_out";
    superseded: "superseded";
    unable_to_complete: "unable_to_complete";
    needs_admin: "needs_admin";
    escalated: "escalated";
}>;
export type DispatchStatus = z.infer<typeof dispatchStatusSchema>;
export declare const dispatchLifeSafetySchema: z.ZodObject<{
    trapped: z.ZodBoolean;
    injured: z.ZodBoolean;
    urgencyReason: z.ZodOptional<z.ZodString>;
    peopleNeedingHelp: z.ZodOptional<z.ZodNumber>;
    vulnerableGroups: z.ZodOptional<z.ZodPipe<z.ZodArray<z.ZodUnknown>, z.ZodTransform<("older_adult" | "child" | "pwd" | "pregnant")[], unknown[]>>>;
    peoplePosition: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
        roof: "roof";
        upper_floor: "upper_floor";
        ground_floor: "ground_floor";
    }>>>;
    reporterOnScene: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export type DispatchLifeSafety = z.infer<typeof dispatchLifeSafetySchema>;
/**
 * The single rule for "does this report have people at risk, and what do we
 * know about them". Used by the admin triage queue and by the responder brief
 * so the two never disagree. Reads report_ops.triage tolerantly: each detail is
 * validated on its own, so one malformed field never hides the "trapped" flag.
 */
export declare function lifeSafetyFromTriage(triageValue: unknown): DispatchLifeSafety | undefined;
export declare const dispatchDocSchema: z.ZodObject<{
    reportId: z.ZodString;
    assignedTo: z.ZodObject<{
        uid: z.ZodString;
        agencyId: z.ZodString;
        municipalityId: z.ZodString;
    }, z.core.$strip>;
    dispatchedBy: z.ZodString;
    dispatchedByRole: z.ZodEnum<{
        municipal_admin: "municipal_admin";
        agency_admin: "agency_admin";
    }>;
    dispatchedAt: z.ZodNumber;
    status: z.ZodEnum<{
        pending: "pending";
        accepted: "accepted";
        declined: "declined";
        acknowledged: "acknowledged";
        en_route: "en_route";
        on_scene: "on_scene";
        resolved: "resolved";
        cancelled: "cancelled";
        timed_out: "timed_out";
        superseded: "superseded";
        unable_to_complete: "unable_to_complete";
        needs_admin: "needs_admin";
        escalated: "escalated";
    }>;
    statusUpdatedAt: z.ZodNumber;
    acknowledgementDeadlineAt: z.ZodNumber;
    acknowledgedAt: z.ZodOptional<z.ZodNumber>;
    enRouteAt: z.ZodOptional<z.ZodNumber>;
    onSceneAt: z.ZodOptional<z.ZodNumber>;
    resolvedAt: z.ZodOptional<z.ZodNumber>;
    cancelledAt: z.ZodOptional<z.ZodNumber>;
    cancelledBy: z.ZodOptional<z.ZodString>;
    cancelReason: z.ZodOptional<z.ZodString>;
    timeoutReason: z.ZodOptional<z.ZodString>;
    declineReason: z.ZodOptional<z.ZodString>;
    resolutionSummary: z.ZodOptional<z.ZodString>;
    proofPhotoUrl: z.ZodOptional<z.ZodString>;
    requestedByMunicipalAdmin: z.ZodOptional<z.ZodBoolean>;
    requestId: z.ZodOptional<z.ZodString>;
    idempotencyKey: z.ZodString;
    idempotencyPayloadHash: z.ZodString;
    schemaVersion: z.ZodNumber;
    reporterContactPhone: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    lifeSafety: z.ZodOptional<z.ZodObject<{
        trapped: z.ZodBoolean;
        injured: z.ZodBoolean;
        urgencyReason: z.ZodOptional<z.ZodString>;
        peopleNeedingHelp: z.ZodOptional<z.ZodNumber>;
        vulnerableGroups: z.ZodOptional<z.ZodPipe<z.ZodArray<z.ZodUnknown>, z.ZodTransform<("older_adult" | "child" | "pwd" | "pregnant")[], unknown[]>>>;
        peoplePosition: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
            roof: "roof";
            upper_floor: "upper_floor";
            ground_floor: "ground_floor";
        }>>>;
        reporterOnScene: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strip>>;
}, z.core.$strict>;
declare const advanceDispatchTargetSchema: z.ZodEnum<{
    acknowledged: "acknowledged";
    en_route: "en_route";
    on_scene: "on_scene";
    resolved: "resolved";
}>;
export declare const advanceDispatchRequestSchema: z.ZodObject<{
    dispatchId: z.ZodString;
    to: z.ZodEnum<{
        acknowledged: "acknowledged";
        en_route: "en_route";
        on_scene: "on_scene";
        resolved: "resolved";
    }>;
    resolutionSummary: z.ZodOptional<z.ZodString>;
    idempotencyKey: z.ZodUUID;
}, z.core.$strict>;
export type AdvanceDispatchTarget = z.infer<typeof advanceDispatchTargetSchema>;
export type AdvanceDispatchRequest = z.infer<typeof advanceDispatchRequestSchema>;
export type DispatchDoc = z.infer<typeof dispatchDocSchema>;
export {};
//# sourceMappingURL=dispatches.d.ts.map