"use client";

import React, { useState } from "react";
import { Edit2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isBuiltinTemplateLabel,
  MAX_TEMPLATE_LABEL_LENGTH,
  normalizeTemplateLabel,
  useSettingsStore,
} from "@/store";

export default function EditModal() {
  const {
    templateLabel,
    templates,
    changeTemplate,
    setTemplateLabel,
  } = useSettingsStore();
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen && isBuiltinTemplateLabel(templateLabel)) {
      alert("Built-in templates cannot be renamed.");
      return;
    }
    setNewName("");
    setOpen(isOpen);
  };

  function handleEdit() {
    const label = normalizeTemplateLabel(newName);
    if (!label) {
      alert("Please enter a template name.");
      return;
    }

    if (templates.hasOwnProperty(label) && label !== templateLabel) {
      alert(`${label} Template is already in use.`);
      return;
    }

    const currentTemplate = templates[templateLabel];

    // Delete old name and add new name if different
    if (label !== templateLabel) {
      useSettingsStore.setState((state) => {
        const newTemplates = { ...state.templates };
        delete newTemplates[templateLabel];
        newTemplates[label] = currentTemplate;
        return { templates: newTemplates };
      });

      changeTemplate(currentTemplate);
      setTemplateLabel(label);
    }

    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          title="Edit template"
          aria-label="Edit template"
          className="cursor-pointer"
        >
          <Edit2 className="size-8" />
        </Button>
      </DialogTrigger>

      <DialogContent className="w-110">
        <DialogHeader>
          <DialogTitle className="text-3xl font-semibold">
            Edit Template
          </DialogTitle>
          <DialogDescription className="text-xl">
            Change the name of your template.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label
              htmlFor="new-template-name"
              className="text-2xl font-semibold"
            >
              New Template Name
            </Label>
            <Input
              id="new-template-name"
              className="text-2xl md:text-2xl font-semibold placeholder:text-2xl h-12"
              placeholder={templateLabel}
              value={newName}
              maxLength={MAX_TEMPLATE_LABEL_LENGTH}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            size="2xl"
            className="cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            onClick={handleEdit}
            size="2xl"
            className="cursor-pointer hover:bg-primary/80"
          >
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
