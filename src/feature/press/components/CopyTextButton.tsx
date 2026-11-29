import { Button } from "assets/components/ui/button";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

/** Copies a block of text and says so for a moment. */
export const CopyTextButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard refused (insecure context, permissions): the text stays
      // selectable on the page, so there is nothing else to do.
    }
  };

  return (
    <Button variant='ghost' size='sm' onClick={handleCopy}>
      {copied ? (
        <Check className='text-emerald-400' aria-hidden />
      ) : (
        <Copy aria-hidden />
      )}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
};
