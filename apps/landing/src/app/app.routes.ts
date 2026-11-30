import { Routes } from '@angular/router';
import { Component } from '@angular/core';

@Component({ selector: 'app-home', template: '' })
class Home {}

export const routes: Routes = [{ path: '', component: Home }];
