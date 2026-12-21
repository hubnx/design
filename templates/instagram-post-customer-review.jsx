<Frame name="Customer review" w={1080} h={1080} flex="col" bg="#083C40">
  <Frame name="Customer story ⇄" w="fill" h="fill" flex="col" px={72} py={54} gap={52}>
    <Frame name="Byline" w="fill" h="hug" flex="row" gap={28} items="center">
      <Ellipse name="Rider photo?" w={126} h={126} fills={[linearGradient([['#82BDB3', 0], ['#D6E0C4', 0.55], ['#FFE7B5', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Frame name="Rider" w="fill" h="hug" flex="col" gap={4}>
        <Text name="Customer" w="fill" size={46} font="DM Sans" weight={700} color="#ABEFDB">Ellen Price</Text>
        <Text name="Service and date" w="fill" size={32} font="DM Sans" weight={500} color="#D0E7DE">Full service · 8 December 2026</Text>
      </Frame>
    </Frame>
    <Frame name="Review" w="fill" h="fill" flex="col" justify="center" gap={36}>
      <Vector name="Five stars" w={322} h={50} bg="#FFCC70" d="M26 0L34 16L52 19L39 32L42 50L26 41L10 50L13 32L0 19L18 16Z M93 0L101 16L119 19L106 32L109 50L93 41L77 50L80 32L67 19L85 16Z M160 0L168 16L186 19L173 32L176 50L160 41L144 50L147 32L134 19L152 16Z M227 0L235 16L253 19L240 32L243 50L227 41L211 50L214 32L201 19L219 16Z M294 0L302 16L320 19L307 32L310 50L294 41L278 50L281 32L268 19L286 16Z" />
      <Text name="Review text" w="fill" size={80} font="Lora" weight={500} lineHeight="118%" letterSpacing="-3%" color="#FFF9E8">“I took in my dad’s old bike. Now I ride it to work every day.”</Text>
    </Frame>
  </Frame>
  <Frame name="Workshop" w="fill" h="hug" flex="row" px={72} py={26} items="center" gap={28} bg="#ABEFDB">
    <Text name="Business" w="fill" size={44} font="DM Sans" weight={700} letterSpacing="-3%" color="#083C40">Two Wheels, Bristol</Text>
    <Vector name="Wheels?" w={156} h={76} bg="#083C40" fillRule="evenodd" d="M38 0A38 38 0 1 1 38 76A38 38 0 1 1 38 0Z M38 9A29 29 0 1 1 38 67A29 29 0 1 1 38 9Z M118 0A38 38 0 1 1 118 76A38 38 0 1 1 118 0Z M118 9A29 29 0 1 1 118 67A29 29 0 1 1 118 9Z" />
  </Frame>
</Frame>
