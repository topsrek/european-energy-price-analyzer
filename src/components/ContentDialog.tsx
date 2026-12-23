import { Suspense, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

interface ContentDialogProps {
  trigger: ReactNode;
  title: string;
  description: string;
  className?: string;
  /** May be a lazy component; it is loaded when the dialog opens. */
  children: ReactNode;
}

/** Dialog with a long text that is not needed until it is opened. */
const ContentDialog = ({ trigger, title, description, className, children }: ContentDialogProps) => (
  <Dialog>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className={className}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <Suspense
        fallback={
          <div role="status" className="flex h-[60vh] items-center justify-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="sr-only">Wird geladen…</span>
          </div>
        }
      >
        {children}
      </Suspense>
    </DialogContent>
  </Dialog>
);

export default ContentDialog;
