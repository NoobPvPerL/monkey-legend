import {createContext} from 'react';
// An empty map still identifies a local game: never fetch online resources from this view.
export const LocalArt=createContext<Readonly<Record<string,string>>|null>(null);
