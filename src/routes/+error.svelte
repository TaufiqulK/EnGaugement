<script lang="ts">
	import { page } from '$app/state';
</script>
<h1>{page.status === 404 ? 'Page not found' : 'Something broke'}</h1>
<p class="sub" style="margin:0.8rem 0 1.2rem">{page.status === 404 && page.error?.message === 'Not Found' ? 'That page does not exist.' : page.error?.message}</p>
<p><a class="btn" href="/">Go to the overview</a></p>
