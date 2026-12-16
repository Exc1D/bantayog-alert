import { z } from 'zod';
export declare const locationConfidenceSchema: z.ZodEnum<{
    exact: "exact";
    approximate: "approximate";
    manual: "manual";
}>;
export declare const vulnerableGroupSchema: z.ZodEnum<{
    older_adult: "older_adult";
    child: "child";
    pwd: "pwd";
    pregnant: "pregnant";
}>;
export declare const peoplePositionSchema: z.ZodEnum<{
    roof: "roof";
    upper_floor: "upper_floor";
    ground_floor: "ground_floor";
}>;
export declare const MAX_PEOPLE_NEEDING_HELP = 500;
export declare const VULNERABLE_GROUP_LABELS: Record<VulnerableGroup, string>;
export declare const PEOPLE_POSITION_LABELS: Record<PeoplePosition, string>;
export declare const reportTriageSchema: z.ZodObject<{
    peopleInjured: z.ZodBoolean;
    peopleTrapped: z.ZodBoolean;
    locationConfidence: z.ZodEnum<{
        exact: "exact";
        approximate: "approximate";
        manual: "manual";
    }>;
    urgencyReason: z.ZodOptional<z.ZodString>;
    peopleNeedingHelp: z.ZodOptional<z.ZodNumber>;
    vulnerableGroups: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        older_adult: "older_adult";
        child: "child";
        pwd: "pwd";
        pregnant: "pregnant";
    }>>>;
    peoplePosition: z.ZodOptional<z.ZodEnum<{
        roof: "roof";
        upper_floor: "upper_floor";
        ground_floor: "ground_floor";
    }>>;
    reporterOnScene: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const hazardTagSchema: z.ZodObject<{
    hazardZoneId: z.ZodString;
    geohash: z.ZodString;
    hazardType: z.ZodEnum<{
        flood: "flood";
        landslide: "landslide";
        storm_surge: "storm_surge";
    }>;
}, z.core.$strict>;
export declare const reportDocSchema: z.ZodObject<{
    municipalityId: z.ZodString;
    barangayId: z.ZodString;
    reporterRole: z.ZodEnum<{
        citizen: "citizen";
        responder: "responder";
    }>;
    reportType: z.ZodEnum<{
        flood: "flood";
        fire: "fire";
        earthquake: "earthquake";
        typhoon: "typhoon";
        landslide: "landslide";
        storm_surge: "storm_surge";
        medical: "medical";
        accident: "accident";
        structural: "structural";
        security: "security";
        other: "other";
    }>;
    severity: z.ZodEnum<{
        low: "low";
        medium: "medium";
        high: "high";
    }>;
    status: z.ZodEnum<{
        draft_inbox: "draft_inbox";
        new: "new";
        awaiting_verify: "awaiting_verify";
        verified: "verified";
        assigned: "assigned";
        acknowledged: "acknowledged";
        en_route: "en_route";
        on_scene: "on_scene";
        resolved: "resolved";
        closed: "closed";
        reopened: "reopened";
        rejected: "rejected";
        cancelled: "cancelled";
        cancelled_false_report: "cancelled_false_report";
        merged_as_duplicate: "merged_as_duplicate";
    }>;
    publicLocation: z.ZodObject<{
        lat: z.ZodNumber;
        lng: z.ZodNumber;
    }, z.core.$strict>;
    mediaRefs: z.ZodDefault<z.ZodArray<z.ZodString>>;
    description: z.ZodString;
    submittedAt: z.ZodNumber;
    verifiedAt: z.ZodOptional<z.ZodNumber>;
    retentionExempt: z.ZodDefault<z.ZodBoolean>;
    visibilityClass: z.ZodEnum<{
        internal: "internal";
        public_alertable: "public_alertable";
    }>;
    visibility: z.ZodObject<{
        scope: z.ZodEnum<{
            provincial: "provincial";
            municipality: "municipality";
            shared: "shared";
        }>;
        sharedWith: z.ZodDefault<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>;
    source: z.ZodEnum<{
        web: "web";
        sms: "sms";
        responder_witness: "responder_witness";
    }>;
    hasPhotoAndGPS: z.ZodDefault<z.ZodBoolean>;
    schemaVersion: z.ZodNumber;
    municipalityLabel: z.ZodString;
    correlationId: z.ZodUUID;
}, z.core.$strict>;
export declare const reportPrivateDocSchema: z.ZodObject<{
    municipalityId: z.ZodString;
    reporterUid: z.ZodString;
    isPseudonymous: z.ZodBoolean;
    publicTrackingRef: z.ZodString;
    createdAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportOpsDocSchema: z.ZodObject<{
    municipalityId: z.ZodString;
    status: z.ZodEnum<{
        draft_inbox: "draft_inbox";
        new: "new";
        awaiting_verify: "awaiting_verify";
        verified: "verified";
        assigned: "assigned";
        acknowledged: "acknowledged";
        en_route: "en_route";
        on_scene: "on_scene";
        resolved: "resolved";
        closed: "closed";
        reopened: "reopened";
        rejected: "rejected";
        cancelled: "cancelled";
        cancelled_false_report: "cancelled_false_report";
        merged_as_duplicate: "merged_as_duplicate";
    }>;
    severity: z.ZodEnum<{
        low: "low";
        medium: "medium";
        high: "high";
    }>;
    createdAt: z.ZodNumber;
    agencyIds: z.ZodDefault<z.ZodArray<z.ZodString>>;
    activeResponderCount: z.ZodDefault<z.ZodNumber>;
    requiresLocationFollowUp: z.ZodDefault<z.ZodBoolean>;
    reportType: z.ZodOptional<z.ZodEnum<{
        flood: "flood";
        fire: "fire";
        earthquake: "earthquake";
        typhoon: "typhoon";
        landslide: "landslide";
        storm_surge: "storm_surge";
        medical: "medical";
        accident: "accident";
        structural: "structural";
        security: "security";
        other: "other";
    }>>;
    triage: z.ZodOptional<z.ZodObject<{
        peopleInjured: z.ZodBoolean;
        peopleTrapped: z.ZodBoolean;
        locationConfidence: z.ZodEnum<{
            exact: "exact";
            approximate: "approximate";
            manual: "manual";
        }>;
        urgencyReason: z.ZodOptional<z.ZodString>;
        peopleNeedingHelp: z.ZodOptional<z.ZodNumber>;
        vulnerableGroups: z.ZodOptional<z.ZodArray<z.ZodEnum<{
            older_adult: "older_adult";
            child: "child";
            pwd: "pwd";
            pregnant: "pregnant";
        }>>>;
        peoplePosition: z.ZodOptional<z.ZodEnum<{
            roof: "roof";
            upper_floor: "upper_floor";
            ground_floor: "ground_floor";
        }>>;
        reporterOnScene: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>;
    nearestLandmark: z.ZodOptional<z.ZodString>;
    locationGeohash: z.ZodOptional<z.ZodString>;
    duplicateClusterId: z.ZodOptional<z.ZodString>;
    hazardZoneIdList: z.ZodOptional<z.ZodArray<z.ZodString>>;
    visibility: z.ZodObject<{
        scope: z.ZodEnum<{
            provincial: "provincial";
            municipality: "municipality";
            shared: "shared";
        }>;
        sharedWith: z.ZodDefault<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>;
    updatedAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportSharingDocSchema: z.ZodObject<{
    ownerMunicipalityId: z.ZodString;
    reportId: z.ZodString;
    sharedWith: z.ZodArray<z.ZodString>;
    createdAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportNoteDocSchema: z.ZodObject<{
    reportId: z.ZodString;
    authorUid: z.ZodString;
    body: z.ZodString;
    createdAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const submitReportFeedbackInputSchema: z.ZodObject<{
    reportId: z.ZodString;
    addressed: z.ZodBoolean;
    comment: z.ZodPipe<z.ZodOptional<z.ZodString>, z.ZodTransform<string | undefined, string | undefined>>;
}, z.core.$strict>;
export declare const reportFeedbackDocSchema: z.ZodObject<{
    reportId: z.ZodString;
    reporterUid: z.ZodString;
    addressed: z.ZodBoolean;
    comment: z.ZodOptional<z.ZodString>;
    submittedAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportSharingEventDocSchema: z.ZodObject<{
    targetMunicipalityId: z.ZodString;
    sharedBy: z.ZodString;
    sharedAt: z.ZodNumber;
    sharedReason: z.ZodOptional<z.ZodString>;
    source: z.ZodEnum<{
        manual: "manual";
        auto: "auto";
    }>;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportContactsDocSchema: z.ZodObject<{
    reportId: z.ZodString;
    reporterUid: z.ZodString;
    reporterName: z.ZodOptional<z.ZodString>;
    reporterPhoneHash: z.ZodString;
    createdAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportLookupDocSchema: z.ZodObject<{
    publicTrackingRef: z.ZodString;
    reportId: z.ZodString;
    tokenHash: z.ZodString;
    expiresAt: z.ZodNumber;
    createdAt: z.ZodNumber;
    schemaVersion: z.ZodNumber;
}, z.core.$strict>;
export declare const reportInboxDocSchema: z.ZodObject<{
    reporterUid: z.ZodString;
    clientCreatedAt: z.ZodNumber;
    idempotencyKey: z.ZodString;
    publicRef: z.ZodString;
    secretHash: z.ZodString;
    correlationId: z.ZodUUID;
    payload: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    processedAt: z.ZodOptional<z.ZodNumber>;
    processingStartedAt: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    lastProcessingFailedAt: z.ZodOptional<z.ZodNumber>;
    lastProcessingError: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type HazardTag = z.infer<typeof hazardTagSchema>;
export type ReportDoc = z.infer<typeof reportDocSchema>;
export type ReportPrivateDoc = z.infer<typeof reportPrivateDocSchema>;
export type ReportOpsDoc = z.infer<typeof reportOpsDocSchema>;
export type ReportSharingDoc = z.infer<typeof reportSharingDocSchema>;
export type ReportNoteDoc = z.infer<typeof reportNoteDocSchema>;
export type SubmitReportFeedbackInput = z.infer<typeof submitReportFeedbackInputSchema>;
export type ReportFeedbackDoc = z.infer<typeof reportFeedbackDocSchema>;
export type ReportSharingEventDoc = z.infer<typeof reportSharingEventDocSchema>;
export type ReportContactsDoc = z.infer<typeof reportContactsDocSchema>;
export type ReportLookupDoc = z.infer<typeof reportLookupDocSchema>;
export type ReportInboxDoc = z.infer<typeof reportInboxDocSchema>;
export declare const inboxPayloadSchema: z.ZodObject<{
    reportType: z.ZodString;
    description: z.ZodString;
    severity: z.ZodEnum<{
        low: "low";
        medium: "medium";
        high: "high";
    }>;
    source: z.ZodEnum<{
        web: "web";
        sms: "sms";
        responder_witness: "responder_witness";
    }>;
    clientDraftRef: z.ZodOptional<z.ZodString>;
    publicLocation: z.ZodOptional<z.ZodObject<{
        lat: z.ZodNumber;
        lng: z.ZodNumber;
    }, z.core.$strict>>;
    exactLocation: z.ZodOptional<z.ZodObject<{
        lat: z.ZodNumber;
        lng: z.ZodNumber;
    }, z.core.$strict>>;
    pendingMediaIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    municipalityId: z.ZodOptional<z.ZodString>;
    barangayId: z.ZodOptional<z.ZodString>;
    nearestLandmark: z.ZodOptional<z.ZodString>;
    triage: z.ZodOptional<z.ZodObject<{
        peopleInjured: z.ZodBoolean;
        peopleTrapped: z.ZodBoolean;
        locationConfidence: z.ZodEnum<{
            exact: "exact";
            approximate: "approximate";
            manual: "manual";
        }>;
        urgencyReason: z.ZodOptional<z.ZodString>;
        peopleNeedingHelp: z.ZodOptional<z.ZodNumber>;
        vulnerableGroups: z.ZodOptional<z.ZodArray<z.ZodEnum<{
            older_adult: "older_adult";
            child: "child";
            pwd: "pwd";
            pregnant: "pregnant";
        }>>>;
        peoplePosition: z.ZodOptional<z.ZodEnum<{
            roof: "roof";
            upper_floor: "upper_floor";
            ground_floor: "ground_floor";
        }>>;
        reporterOnScene: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>;
    contact: z.ZodOptional<z.ZodObject<{
        phone: z.ZodString;
        smsConsent: z.ZodLiteral<true>;
    }, z.core.$strict>>;
    followUpConsent: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export type InboxPayload = z.infer<typeof inboxPayloadSchema>;
export type ReportTriage = z.infer<typeof reportTriageSchema>;
export type VulnerableGroup = z.infer<typeof vulnerableGroupSchema>;
export type PeoplePosition = z.infer<typeof peoplePositionSchema>;
/** The optional "who needs help, and where" answers that follow "trapped / injured". */
export type RescueDetails = Pick<ReportTriage, 'peopleNeedingHelp' | 'vulnerableGroups' | 'peoplePosition' | 'reporterOnScene'>;
/**
 * Keeps only well-formed rescue details, each checked on its own, so one bad
 * value costs that detail and never the rest. The one reading of these answers
 * for the citizen app (before anything is stored or sent) and for the server
 * (when it copies them onto a dispatch), so the two never disagree.
 */
export declare function pickRescueDetails(source: unknown): RescueDetails;
//# sourceMappingURL=reports.d.ts.map