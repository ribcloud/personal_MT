try {
        var storedTheme = localStorage.getItem('financas-mt-theme');
        if (storedTheme === 'dark') {
          document.documentElement.classList.add('dark');
        } else if (storedTheme === 'classic') {
          document.documentElement.classList.add('classic');
        }
      } catch (e) {}
