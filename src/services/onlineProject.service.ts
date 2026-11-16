import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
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

      await setDoc(doc(db, 'online_quotations', quotationId), newQuotation);

      // Update request status
      await updateDoc(doc(db, 'online_project_requests', quotationData.requestId), {
        status: 'quotation_pending',
        updatedAt: new Date().toISOString()
      });

      return quotationId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_quotations');
      return '';
    }
  }

  public static async acceptQuotation(quotationId: string): Promise<string> {
    try {
      const qRef = doc(db, 'online_quotations', quotationId);
      const qSnap = await getDoc(qRef);
      if (!qSnap.exists()) {
        throw new Error('Quotation not found.');
      }
      const quotation = qSnap.data() as OnlineQuotation;

      if (quotation.status !== 'pending') {
        throw new Error('Quotation is no longer pending or has expired.');
      }

      const projectId = `olp-${Date.now()}`;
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

      // Atomic updates
      await setDoc(doc(db, 'online_projects', projectId), newProject);
      await updateDoc(qRef, { status: 'accepted', updatedAt: new Date().toISOString() });
      await updateDoc(doc(db, 'online_project_requests', quotation.requestId), {
        status: 'quotation_accepted',
        updatedAt: new Date().toISOString()
      });

      return projectId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_projects');
      return '';
    }
  }

  public static async submitDelivery(projectId: string, providerId: string, description: string, fileUrls: string[]): Promise<void> {
    try {
      const pRef = doc(db, 'online_projects', projectId);
      const pSnap = await getDoc(pRef);
      if (!pSnap.exists()) throw new Error('Project not found.');
      const project = pSnap.data() as OnlineProject;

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
      await updateDoc(pRef, {
        deliveries: updatedDeliveries,
        status: 'submitted_for_review',
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_projects/${projectId}`);
    }
  }

  public static async requestRevision(projectId: string, customerFeedback: string): Promise<void> {
    try {
      const pRef = doc(db, 'online_projects', projectId);
      const pSnap = await getDoc(pRef);
      if (!pSnap.exists()) throw new Error('Project not found.');
      const project = pSnap.data() as OnlineProject;

      if (project.revisionCount >= project.maxRevisions) {
        throw new Error('Maximum revision allowance reached for this project quotation.');
      }

      const deliveries = [...project.deliveries];
      if (deliveries.length > 0) {
        deliveries[deliveries.length - 1].status = 'revision_requested';
        deliveries[deliveries.length - 1].customerFeedback = customerFeedback;
      }

      await updateDoc(pRef, {
        deliveries,
        revisionCount: project.revisionCount + 1,
        status: 'revision_requested',
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_projects/${projectId}`);
    }
  }

  public static async acceptDeliveryAndComplete(projectId: string): Promise<void> {
    try {
      const pRef = doc(db, 'online_projects', projectId);
      const pSnap = await getDoc(pRef);
      if (!pSnap.exists()) throw new Error('Project not found.');
      const project = pSnap.data() as OnlineProject;

      const deliveries = [...project.deliveries];
      if (deliveries.length > 0) {
        deliveries[deliveries.length - 1].status = 'accepted';
      }

      await updateDoc(pRef, {
        deliveries,
        status: 'completed',
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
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
