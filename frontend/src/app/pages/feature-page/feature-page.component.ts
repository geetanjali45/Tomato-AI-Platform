import { Component, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

interface FeaturePageInfo { title: string; description: string; status: string; }

@Component({
  selector: 'app-feature-page',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './feature-page.component.html',
})
export class FeaturePageComponent {
  readonly page = signal<FeaturePageInfo>({ title: 'Workspace', description: '', status: 'NOT MIGRATED' });
  constructor(route: ActivatedRoute) {
    route.data.subscribe(data => this.page.set({
      title: String(data['title'] || 'Workspace'),
      description: String(data['description'] || ''),
      status: String(data['status'] || 'NOT MIGRATED'),
    }));
  }
}
