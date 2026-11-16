/**
 * TUMA Location, Milestone & Audit Logging Services
 */
import { TaskMilestone } from '../types';

export interface LocationCoordinate {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  timestamp: string;
}

export class TrackingService {
  public static calculateMilestoneProgress(milestones: TaskMilestone[]): number {
    if (!milestones.length) return 0;
    const completed = milestones.filter((m) => m.status === 'completed').length;
    return Math.round((completed / milestones.length) * 100);
  }
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actorId: string;
  actorRole: string;
  taskId?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export class AuditService {
  public static logAction(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    return {
      ...entry,
      id: `LOG-${Date.now()}`,
      timestamp: new Date().toISOString(),
    };
  }
}
