// Small parts of the place lists that other pages use too.
import { Icon } from "../ui/kit";
import { catOf } from "./cats";
export const Dotc = ({ cat }: { cat: string }) => <span class="dotc" style={{ background: `var(${catOf(cat).color})` }}><Icon n={catOf(cat).icon} fill size={18} /></span>;
