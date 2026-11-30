import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react";
import { openPage, pageHref } from "../lib";
import type { PageParams } from "../lib";

interface PageLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  view: string;
  params?: PageParams;
  ref?: Ref<HTMLAnchorElement>;
}
export function PageLink({ view, params, onClick, ...props }: PageLinkProps) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openPage(view, params);
  };
  return <a {...props} href={pageHref(view, params)} onClick={follow} />;
}
