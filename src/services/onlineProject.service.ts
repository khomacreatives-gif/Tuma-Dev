import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  runTransaction,
  setDoc,
  updateDoc, 
  query, 
  where, 
  orderBy 
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { 
  OnlineProjectRequest, 
  OnlineQuotation, 
  OnlineProject, 
  OnlineProjectDelivery, 
  OnlineProjectReview 
} from '../types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.error('Firestore Error in OnlineProjectService: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const MINIMUM_ONLINE_SERVICE_FEE_MWK = 5000;

export class OnlineProjectService {
  public static calculateQuotationTotal(professionalFeeMWK: number): { tumaServiceFeeMWK: number; totalAmountMWK: number } {
    const tumaServiceFeeMWK = Math.max(MINIMUM_ONLINE_SERVICE_FEE_MWK, Math.round(professionalFeeMWK * 0.15));
    const totalAmountMWK = professionalFeeMWK + tumaServiceFeeMWK;
    return { tumaServiceFeeMWK, totalAmountMWK };
  }

  public static async submitProjectRequest(requestData: Omit<OnlineProjectRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>): Promise<string> {
    try {
      const requestId = `opr-${Date.now()}`;
      const newRequest: OnlineProjectRequest = {
        ...requestData,
        id: requestId,
        status: 'request_submitted',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'online_project_requests', requestId), newRequest);
      return requestId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_project_requests');
      return '';
    }
  }

  public static async submitQuotation(quotationData: Omit<OnlineQuotation, 'id' | 'tumaServiceFeeMWK' | 'totalAmountMWK' | 'status' | 'versionNumber' | 'createdAt' | 'updatedAt'>): Promise<string> {
    try {
      const quotationId = `oqt-${Date.now()}`;
      const { tumaServiceFeeMWK, totalAmountMWK } = this.calculateQuotationTotal(quotationData.professionalFeeMWK);

      await runTransaction(db, async (transaction) => {
        const reqRef = doc(db, 'online_project_requests', quotationData.requestId);
        const reqSnap = await transaction.get(reqRef);
        if (!reqSnap.exists()) {
          throw new Error('Project request not found.');
        }

        const newQuotation: OnlineQuotation = {
          ...quotationData,
          id: quotationId,
          tumaServiceFeeMWK,
          totalAmountMWK,
          status: 'pending',
          versionNumber: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        transaction.set(doc(db, 'online_quotations', quotationId), newQuotation);
        transaction.update(reqRef, {
          status: 'quotation_pending',
          updatedAt: new Date().toISOString()
        });
      });

      return quotationId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_quotations');
      return '';
    }
  }

  public static async acceptQuotation(quotationId: string): Promise<string> {
    try {
      if (!auth.currentUser || !auth.currentUser.uid) {
        throw new Error('Unauthenticated user attempting quotation acceptance.');
      }
      const callerUid = auth.currentUser.uid;

      const projectId = `olp-${Date.now()}`;
      await runTransaction(db, async (transaction) => {
        const qRef = doc(db, 'online_quotations', quotationId);
        const qSnap = await transaction.get(qRef);
        if (!qSnap.exists()) {
          throw new Error('Quotation not found.');
        }
        const quotation = qSnap.data() as OnlineQuotation;

        if (quotation.customerId !== callerUid) {
          throw new Error('Unauthorized customer attempting quotation acceptance.');
        }

        if (quotation.status !== 'pending') {
          throw new Error('Quotation is no longer pending or has expired.');
        }

        const reqRef = doc(db, 'online_project_requests', quotation.requestId);
        const reqSnap = await transaction.get(reqRef);
        if (!reqSnap.exists()) {
          throw new Error('Project request not found.');
        }

        // Calculate fees authoritatively to verify quotation amounts
        const { tumaServiceFeeMWK, totalAmountMWK } = this.calculateQuotationTotal(quotation.professionalFeeMWK);
        if (quotation.tumaServiceFeeMWK < tumaServiceFeeMWK || quotation.totalAmountMWK !== totalAmountMWK) {
          throw new Error('Quotation financial calculations do not match authoritative pricing rules.');
        }

        const newProject: OnlineProject = {
          id: projectId,
          requestId: quotation.requestId,
          quotationId: quotation.id,
          providerId: quotation.providerId,
          providerName: quotation.providerName,
          customerId: quotation.customerId,
          customerName: 'Valued Customer',
          title: quotation.scopeOfWork,
          description: quotation.termsAndConditions,
          status: 'quotation_accepted',
          professionalFeeMWK: quotation.professionalFeeMWK,
          tumaServiceFeeMWK: quotation.tumaServiceFeeMWK,
          totalAmountMWK: quotation.totalAmountMWK,
          deliveries: [],
          revisionCount: 0,
          maxRevisions: quotation.includedRevisions,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        const projectRef = doc(db, 'online_projects', projectId);
        transaction.set(projectRef, newProject);
        transaction.update(qRef, { status: 'accepted', updatedAt: new Date().toISOString() });
        transaction.update(reqRef, { status: 'quotation_accepted', updatedAt: new Date().toISOString() });
      });

      return projectId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_projects');
      return '';
    }
  }

  public static async submitDelivery(projectId: string, providerId: string, description: string, fileUrls: string[]): Promise<void> {
    try {
      await runTransaction(db, async (transaction) => {
        const pRef = doc(db, 'online_projects', projectId);
        const pSnap = await transaction.get(pRef);
        if (!pSnap.exists()) throw new Error('Project not found.');
        const project = pSnap.data() as OnlineProject;

        if (project.providerId !== providerId) {
          throw new Error('Unauthorized provider attempting delivery submission.');
        }

        if (!['quotation_accepted', 'project_approved', 'in_progress', 'revision_requested'].includes(project.status)) {
          throw new Error(`Cannot submit delivery for project in status: ${project.status}`);
        }

        const delivery: OnlineProjectDelivery = {
          id: `del-${Date.now()}`,
          projectId,
          providerId,
          description,
          fileUrls,
          submittedAt: new Date().toISOString(),
          status: 'pending_review',
          version: project.deliveries.length + 1
        };

        const updatedDeliveries = [...project.deliveries, delivery];
        transaction.update(pRef, {
          deliveries: updatedDeliveries,
          status: 'submitted_for_review',
          updatedAt: new Date().toISOString()
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_projects/${projectId}`);
    }
  }

  public static async requestRevision(projectId: string, customerFeedback: string): Promise<void> {
    try {
      await runTransaction(db, async (transaction) => {
        const pRef = doc(db, 'online_projects', projectId);
        const pSnap = await transaction.get(pRef);
        if (!pSnap.exists()) throw new Error('Project not found.');
        const project = pSnap.data() as OnlineProject;

        if (project.status !== 'submitted_for_review') {
          throw new Error(`Cannot request revision for project in status: ${project.status}`);
        }

        if (project.revisionCount >= project.maxRevisions) {
          throw new Error('Maximum revision allowance reached for this project quotation.');
        }

        const deliveries = [...project.deliveries];
        if (deliveries.length > 0) {
          deliveries[deliveries.length - 1].status = 'revision_requested';
          deliveries[deliveries.length - 1].customerFeedback = customerFeedback;
        }

        transaction.update(pRef, {
          deliveries,
          revisionCount: project.revisionCount + 1,
          status: 'revision_requested',
          updatedAt: new Date().toISOString()
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_projects/${projectId}`);
    }
  }

  public static async acceptDeliveryAndComplete(projectId: string): Promise<void> {
    try {
      await runTransaction(db, async (transaction) => {
        const pRef = doc(db, 'online_projects', projectId);
        const pSnap = await transaction.get(pRef);
        if (!pSnap.exists()) throw new Error('Project not found.');
        const project = pSnap.data() as OnlineProject;

        if (project.status !== 'submitted_for_review') {
          throw new Error(`Cannot accept delivery for project in status: ${project.status}`);
        }

        const deliveries = [...project.deliveries];
        if (deliveries.length > 0) {
          deliveries[deliveries.length - 1].status = 'accepted';
        }

        transaction.update(pRef, {
          deliveries,
          status: 'completed',
          completedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_projects/${projectId}`);
    }
  }

  public static async submitReview(reviewData: Omit<OnlineProjectReview, 'id' | 'createdAt'>): Promise<string> {
    try {
      const reviewId = `rev-${Date.now()}`;
      const review: OnlineProjectReview = {
        ...reviewData,
        id: reviewId,
        createdAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'online_project_reviews', reviewId), review);
      return reviewId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_project_reviews');
      return '';
    }
  }
}
