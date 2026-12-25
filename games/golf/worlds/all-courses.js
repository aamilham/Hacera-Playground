// Course data of every world. Only the Worker and the tests import this file. A browser loads one world at a time.
import kuil from './kuil/course.js';
import gunung from './gunung/course.js';
import pasar from './pasar/course.js';
import laut from './laut/course.js';
import kutub from './kutub/course.js';
import jamur from './jamur/course.js';

export const COURSES = [kuil, gunung, pasar, laut, kutub, jamur];
