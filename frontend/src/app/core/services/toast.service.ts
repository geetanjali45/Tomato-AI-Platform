import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private lastMessage = '';
  private lastShownAt = 0;

  success(message: string): void { this.show(message, 'success'); }
  error(message: string): void { this.show(message, 'error'); }
  info(message: string): void { this.show(message, 'info'); }

  private show(message: string, kind: 'success' | 'error' | 'info'): void {
    const now = Date.now();
    if (message === this.lastMessage && now - this.lastShownAt < 2500) return;
    this.lastMessage = message;
    this.lastShownAt = now;
    this.snackBar.open(message, 'Dismiss', {
      duration: 6000,
      horizontalPosition: 'end',
      verticalPosition: 'bottom',
      panelClass: ['tomato-toast', 'tomato-toast-' + kind],
    });
  }
}
