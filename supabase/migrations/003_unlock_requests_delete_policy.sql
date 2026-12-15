-- Allow Super Admin to delete test/rejected unlock & tip requests
drop policy if exists "Super admin can delete unlock requests" on public.unlock_requests;
create policy "Super admin can delete unlock requests"
  on public.unlock_requests for delete
  using (public.is_super_admin());
