import { memo, useState } from "react";
import { CircleNotchIcon as CircleNotch } from "@phosphor-icons/react/CircleNotch";
import { Button } from "../components/Button";
import { getApiError } from "../lib/api-error";
import { useReviewRefundRequest } from "../services/orders";
import { ASK_ADMIN_TO_REVIEW_REFUND } from "./needsRefundHelpers";

export interface ReviewRefundRequestActionProps {
  /** Whether the viewer may answer refund requests (`refund.review`). */
  canReview: boolean;
  requestId: string;
  /** The order, as the row shows it: "#ORD-...". */
  orderNumber: string;
  /** What goes back, formatted: "₹600". */
  amount: string;
  /**
   * Paid by bank or UPI transfer: staff send the money back themselves and
   * record it on the order, so there is nothing to refund from here.
   */
  paidByManualTransfer: boolean;
  setNotice?: (message: string) => void;
}

type Answer = "approve" | "reject";

/**
 * Answers a refund a learner asked for: refund it (the money goes back and
 * access to the order ends) or decline it (nothing changes). Asks once more
 * first, because neither can be undone.
 */
export const ReviewRefundRequestAction = memo(
  function ReviewRefundRequestAction({
    canReview,
    requestId,
    orderNumber,
    amount,
    paidByManualTransfer,
    setNotice,
  }: ReviewRefundRequestActionProps) {
    const review = useReviewRefundRequest();
    const [confirming, setConfirming] = useState<Answer | null>(null);

    // Awaited: the row is gone by the time this settles (see
    // RejectTransferRequestAction).
    const answer = async (action: Answer) => {
      try {
        await review.mutateAsync({
          requestId,
          payload: { action, preserveAccess: false },
        });
        setNotice?.(
          action === "approve"
            ? `Refund of ${amount} for order ${orderNumber} made.`
            : `Refund request for order ${orderNumber} declined.`,
        );
      } catch (error) {
        setConfirming(null);
        setNotice?.(
          getApiError(error).message ||
            "The request could not be answered. Please try again.",
        );
      }
    };

    if (!canReview) {
      return (
        <p className="m-0 flex h-10 items-center text-xs font-semibold text-(--muted)">
          {ASK_ADMIN_TO_REVIEW_REFUND}
        </p>
      );
    }

    if (!confirming) {
      return (
        <div className="flex items-center gap-2">
          {!paidByManualTransfer && (
            <Button onClick={() => setConfirming("approve")} variant="quiet">
              Refund {amount}
            </Button>
          )}
          <Button onClick={() => setConfirming("reject")} variant="quiet">
            Decline
          </Button>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-2">
        <Button
          onClick={() => void answer(confirming)}
          disabled={review.isPending}
          title={
            confirming === "approve"
              ? "The money goes back and access to the order ends"
              : "The learner keeps the course and cannot ask again"
          }
          variant="danger"
        >
          {review.isPending && (
            <CircleNotch
              size={14}
              className="animate-spin"
              aria-hidden="true"
            />
          )}
          {confirming === "approve"
            ? `Yes, refund ${amount}`
            : "Yes, decline for good"}
        </Button>
        <Button
          onClick={() => setConfirming(null)}
          disabled={review.isPending}
          variant="quiet"
        >
          Cancel
        </Button>
      </div>
    );
  },
);
