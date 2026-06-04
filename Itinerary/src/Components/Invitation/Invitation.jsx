import React, { useEffect, useState } from "react";
import { Button, FormGroup, Input, Label } from "reactstrap";
import TourGuideList from "./TourGuideList";
import "./Invitation.css";

const Invitation = ({ isOpen, taskId, onClose, onConfirm, initialData }) => {
  const [inviteType, setInviteType] = useState("public");
  const [selectedGuideIds, setSelectedGuideIds] = useState([]);
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setInviteType(initialData?.inviteType || "public");
    setSelectedGuideIds(initialData?.selectedGuideIds || []);
    setNote(initialData?.note || "");
    setErrorMsg("");
  }, [isOpen, initialData]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = () => {
    if (inviteType === "specific" && selectedGuideIds.length === 0) {
      setErrorMsg("Please select at least one guide for a specific invitation.");
      return;
    }

    onConfirm({
      taskId,
      inviteType,
      selectedGuideIds,
      note,
      publishedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="invitation-modal__overlay" role="dialog" aria-modal="true">
      <div className="invitation-modal">
        <div className="invitation-modal__header">
          <h5>Publish Invitation</h5>
          <button className="invitation-modal__close" onClick={onClose} aria-label="Close">
            <i className="ri-close-line" />
          </button>
        </div>

        <p className="invitation-modal__task-id">Task ID: {taskId}</p>

        <FormGroup tag="fieldset">
          <FormGroup check>
            <Label check>
              <Input
                type="radio"
                name="inviteType"
                value="public"
                checked={inviteType === "public"}
                onChange={(event) => setInviteType(event.target.value)}
              />{" "}
              Public Invitation
            </Label>
          </FormGroup>
          <FormGroup check>
            <Label check>
              <Input
                type="radio"
                name="inviteType"
                value="specific"
                checked={inviteType === "specific"}
                onChange={(event) => setInviteType(event.target.value)}
              />{" "}
              Specific Guide Invitation
            </Label>
          </FormGroup>
        </FormGroup>

        <TourGuideList
          selectedGuideIds={selectedGuideIds}
          onSelectionChange={setSelectedGuideIds}
          disabled={inviteType !== "specific"}
        />

        <FormGroup>
          <Label for="inviteNote">Note (Optional)</Label>
          <Input
            id="inviteNote"
            type="textarea"
            rows="3"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Add your extra requirements, e.g. family-friendly or photography."
          />
        </FormGroup>

        {errorMsg && <p className="invitation-modal__error">{errorMsg}</p>}

        <div className="invitation-modal__actions">
          <button type="button" className="invitation-modal__cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <Button className="primary__btn" onClick={handleSubmit}>
            Confirm Publish
          </Button>
        </div>
      </div>
    </div>
  );
};

export default Invitation;
